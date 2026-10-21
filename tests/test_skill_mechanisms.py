import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_player_tower_modules as towers
import build_common_fact_layer as common
import skill_mechanisms as mechanisms
import skill_source_decisions as decisions
from historical_artifact_inputs import historical_artifacts


def extract(script):
    return mechanisms.extract_mechanisms(script, towers._jass_functions, towers.split_arguments, towers._balanced_call_arguments)


def fixture(actions, condition="GetSpellAbilityId()=='A001'"):
    return f"""
function condition takes nothing returns boolean
return {condition}
endfunction
function action takes nothing returns nothing
{actions}
endfunction
function setup takes nothing returns nothing
call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_SPELL_EFFECT)
call TriggerAddCondition(t,Condition(function condition))
call TriggerAddAction(t,function action)
endfunction
"""


class SkillMechanismTests(unittest.TestCase):
    def test_dynamic_cost_retains_formula_and_not_requirement_only(self):
        script = fixture("""if GetHeroStr(GetTriggerUnit(),true)>=Counter[p]*80 then
call UnitAddAbilityBJ('A002',GetTriggerUnit())
call SetPlayerStateBJ(p,PLAYER_STATE_RESOURCE_LUMBER,GetPlayerState(p,PLAYER_STATE_RESOURCE_LUMBER)-1*(Counter[p]*18))
endif""")
        rows = extract(script)["A001"]
        costs = [row for row in rows if row["role"] == "resource_cost"]
        self.assertEqual(len(costs), 1)
        self.assertEqual(costs[0]["operations"][0]["expression"], "1*(Counter[p]*18)")
        self.assertIn("*80", costs[0]["conditions"][-1])
        self.assertEqual(costs[0]["operations"][0]["resource"], "lumber")

    def test_shared_dispatcher_does_not_assign_sibling_or_else_to_skill(self):
        script = fixture("""if GetSpellAbilityId()=='A001' then
call UnitDamageTargetBJ(u,v,100,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)
elseif GetSpellAbilityId()=='A002' then
call UnitDamageTargetBJ(u,v,200,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)
else
call UnitDamageTargetBJ(u,v,999,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)
endif""", "GetSpellAbilityId()=='A001' or GetSpellAbilityId()=='A002'")
        values = extract(script)
        self.assertEqual([row["operations"][0]["expression"] for row in values["A001"]], ["100"])
        self.assertEqual([row["operations"][0]["expression"] for row in values["A002"]], ["200"])
        self.assertIn("not(", values["A002"][0]["conditions"][-2])

    def test_synchronous_callback_preserves_outer_and_inner_conditions(self):
        script = fixture("if Counter==2 then\ncall ForGroup(g,function helper)\nendif")
        script += """
function helper takes nothing returns nothing
if IsUnitEnemy(GetEnumUnit(),p) then
call UnitDamageTargetBJ(u,GetEnumUnit(),x*3,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)
endif
endfunction
"""
        row = extract(script)["A001"][0]
        self.assertEqual(row["role"], "combat")
        self.assertEqual(len(row["conditions"]), 3)
        self.assertEqual(row["operations"][0]["expression"], "x*3")

    def test_variable_rename_is_not_a_numeric_change(self):
        one = extract(fixture("call UnitDamageTargetBJ(UC,target,DU*18,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)"))["A001"][0]["semantic"]
        renamed = extract(fixture("call UnitDamageTargetBJ(NewUnit,victim,RenamedCounter*18,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)"))["A001"][0]["semantic"]
        changed = extract(fixture("call UnitDamageTargetBJ(NewUnit,victim,RenamedCounter*19,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)"))["A001"][0]["semantic"]
        self.assertEqual(one, renamed)
        self.assertNotEqual(one, changed)

    def test_native_prefix_and_rawcode_shaped_variables_still_normalize(self):
        original = fixture("call UnitDamageTargetBJ(S2,A123,GetCounter*18,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)", "GetTriggerUnit()==S2 and GetSpellAbilityId()=='A001'")
        renamed = original.replace("S2", "Tower").replace("A123", "Victim").replace("GetCounter", "Counter")
        self.assertEqual(extract(original)["A001"][0]["semantic"], extract(renamed)["A001"][0]["semantic"])

    def test_digits_in_variable_names_do_not_create_numeric_assignments(self):
        original = fixture("set first=second2\ncall UnitDamageTargetBJ(u,v,100,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)")
        renamed = original.replace("second2", "second")
        before = [row["semantic"] for row in extract(original)["A001"]]
        after = [row["semantic"] for row in extract(renamed)["A001"]]
        self.assertEqual(before, after)

    def test_blizzard_attribute_constants_are_not_variable_renames(self):
        original = fixture("call UnitDamageTargetBJ(u,v,GetHeroStatBJ(bj_HEROSTAT_INT,u,true)*2,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)")
        changed = original.replace("bj_HEROSTAT_INT", "bj_HEROSTAT_STR")
        self.assertNotEqual(extract(original)["A001"][0]["semantic"], extract(changed)["A001"][0]["semantic"])

    def test_native_math_function_identity_is_not_a_variable_rename(self):
        original = fixture("call UnitDamageTargetBJ(u,v,Sin(angle)*2,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)")
        changed = original.replace("Sin(angle)", "Cos(angle)")
        self.assertNotEqual(extract(original)["A001"][0]["semantic"], extract(changed)["A001"][0]["semantic"])

    def test_renamed_script_predicate_keeps_conditional_contract_stable(self):
        original = fixture("if customCheck(u) then\ncall UnitDamageTargetBJ(u,v,10,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)\nendif")
        original += "\nfunction customCheck takes unit u returns boolean\nreturn true\nendfunction\n"
        changed = original.replace("customCheck", "renamedCheck")
        self.assertEqual(extract(original)["A001"][0]["semantic"], extract(changed)["A001"][0]["semantic"])

    def test_ability_level_configuration_retains_changed_level(self):
        original = fixture("call SetUnitAbilityLevel(u,'A002',2)")
        modified = original.replace(",'A002',2", ",'A002',3")
        self.assertNotEqual(extract(original)["A001"][0]["semantic"], extract(modified)["A001"][0]["semantic"])

    def test_trigger_registration_spacing_does_not_drop_mechanisms(self):
        original = fixture("call UnitDamageTargetBJ(u,v,100,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)")
        spaced = original.replace("BJ(t,EVENT", "BJ ( t , EVENT").replace("Condition(t,Condition(", "Condition ( t , Condition ( ").replace("Action(t,function ", "Action ( t , function  ")
        self.assertEqual(extract(original)["A001"][0]["semantic"], extract(spaced)["A001"][0]["semantic"])

    def test_real_early_potion_variable_rename_is_not_a_configuration_change(self):
        values = []
        for map_id in ("b47f4674-19ce-44df-9579-f77b41bcd284", "a8b28dcf-8d49-4986-bc8d-5fb002209a40"):
            script = (historical_artifacts(map_id) / 'raw/war3map.j').read_text(encoding='utf-8-sig')
            values.append({ability: [row["semantic"] for row in extract(script)[ability]] for ability in ("A0PZ", "A0K7", "A0K8")})
        self.assertEqual(values[0], values[1])

    def test_no_inferred_zero_or_full_execution_claim(self):
        contract = mechanisms.build_contract(["A001"], {})
        self.assertEqual(contract["coverage"], "unresolved")
        self.assertEqual(contract["mechanisms"], [])
        self.assertNotIn("damage", contract)

    def test_changing_formula_variable_is_not_erased_as_a_rename(self):
        original = fixture("set first=10\nset second=20\ncall UnitDamageTargetBJ(u,v,first*2,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)")
        modified = original.replace("first*2", "second*2")
        before = [row["semantic"] for row in extract(original)["A001"]]
        after = [row["semantic"] for row in extract(modified)["A001"]]
        self.assertNotEqual(before, after)

    def test_string_predicates_are_preserved_not_treated_as_tooltip_noise(self):
        first = extract(fixture('if GetUnitName(v)=="Boss One" then\ncall UnitDamageTargetBJ(u,v,10,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)\nendif'))["A001"][0]
        second = extract(fixture('if GetUnitName(v)=="Boss Two" then\ncall UnitDamageTargetBJ(u,v,10,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)\nendif'))["A001"][0]
        self.assertIn('"Boss One"', first["semantic"]["conditions"][-1])
        self.assertNotEqual(first["semantic"], second["semantic"])

    def test_auxiliary_binding_stays_separate(self):
        index = extract(fixture("call UnitAddAbilityBJ('A002',u)"))
        contract = mechanisms.build_contract(["Main", "A001"], index)
        self.assertEqual(contract["mechanisms"][0]["bindingRole"], "auxiliary")
        self.assertEqual(contract["mechanisms"][0]["role"], "learning")

    def test_resource_increment_is_not_a_cost(self):
        self.assertNotIn("A001", extract(fixture("call SetPlayerStateBJ(p,PLAYER_STATE_RESOURCE_GOLD,GetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD)+100)")))

    def test_real_latest_dog_learning_cost_has_conditional_formula(self):
        script = (historical_artifacts('7961faf2-4336-4922-8a3f-540e8a8e1e68') / 'raw/war3map.j').read_text(encoding='utf-8-sig')
        rows = extract(script)["A0WN"]
        costs = [row for row in rows if row["role"] == "resource_cost"]
        self.assertTrue(any("*18" in row["operations"][0]["expression"] for row in costs))
        self.assertTrue(all(row["source_line"] > 0 for row in costs))

    def test_source_decision_is_scoped_and_preserves_raw_description(self):
        record = {"skill_id": "A0A8", "actual_data": {"damage": "来源冲突"}, "comparison_fields": {}, "review_notes": ["来源冲突"], "unresolved_fields": [], "needs_manual_review": True,
                  "descriptions": ["攻击力20%"], "abilities": [{"ability_id": "A0A8", "actual_data": {}, "raw_values": {"DataC1": "25", "DataA1": "100"}}]}
        unknown = copy.deepcopy(record)
        decisions.apply_source_decisions(unknown, "h004", "f" * 64, towers._object_damage_evidence)
        # Source-scoped decisions retain a pending overlay on unreviewed sources;
        # the overlay is evidence of non-application, not a gameplay replacement.
        self.assertEqual(unknown.pop("manual_decision_overlay"), {
            "status": "pending_scope_verification", "sourceSha256": "f" * 64,
            "scriptFingerprint": "", "applied": False,
        })
        self.assertEqual(unknown, record)
        decisions.apply_source_decisions(record, "h004", decisions.LATEST_CONFIRMED_MAP, towers._object_damage_evidence)
        self.assertEqual(record["actual_data"]["damage"], "额外伤害25点")
        self.assertEqual(record["descriptions"], ["攻击力20%"])
        self.assertFalse(record["needs_manual_review"])

    def test_late_zero_confirmation_does_not_backfill_earlier_maps(self):
        record = {"skill_id": "A06W", "actual_data": {"resource_cost": "未找到"}, "comparison_fields": {}, "abilities": []}
        old = copy.deepcopy(record)
        decisions.apply_source_decisions(old, "n00W", next(value for value in decisions.REVIEWED_MAP_HASHES if value != decisions.LATEST_CONFIRMED_MAP), towers._object_damage_evidence)
        overlay = old.pop("manual_decision_overlay")
        self.assertEqual(overlay["status"], "pending_scope_verification")
        self.assertFalse(overlay["applied"])
        self.assertNotEqual(overlay["sourceSha256"], decisions.LATEST_CONFIRMED_MAP)
        self.assertEqual(old, record)
        decisions.apply_source_decisions(record, "n00W", decisions.LATEST_CONFIRMED_MAP, towers._object_damage_evidence)
        self.assertEqual(record["actual_data"]["resource_cost"], "0点魔法（用户确认）")

        future = copy.deepcopy(old)
        future["comparison_fields"]["script.fingerprint"] = decisions.THUNDER_CLAP_SCRIPT_FINGERPRINT
        decisions.apply_source_decisions(
            future,
            "n00W",
            "e" * 64,
            towers._object_damage_evidence,
            "V8.8.2",
        )
        self.assertEqual(future["actual_data"]["resource_cost"], "未找到")
        self.assertEqual(future["comparison_fields"], {
            "script.fingerprint": decisions.THUNDER_CLAP_SCRIPT_FINGERPRINT,
        })
        self.assertNotIn("source_decisions", future)
        self.assertEqual(future["manual_decision_overlay"], {
            "status": "pending_scope_verification", "sourceSha256": "e" * 64,
            "scriptFingerprint": decisions.THUNDER_CLAP_SCRIPT_FINGERPRINT,
            "applied": False,
        })

    def test_group_attack_fingerprint_alone_cannot_extend_reviewed_source_scope(self):
        record = {"skill_id": "A0A8", "actual_data": {"damage": "来源冲突"}, "comparison_fields": {"script.fingerprint": decisions.GROUP_ATTACK_SCRIPT_FINGERPRINT}, "review_notes": ["来源冲突"], "unresolved_fields": [], "needs_manual_review": True,
                  "descriptions": ["攻击力20%"], "abilities": [{"ability_id": "A0A8", "actual_data": {}, "raw_values": {"DataC1": "25", "DataA1": "100"}}]}
        original = copy.deepcopy(record)
        decisions.apply_source_decisions(record, "h004", "e" * 64, towers._object_damage_evidence, "V8.8.2")
        self.assertEqual(record.pop("manual_decision_overlay"), {
            "status": "pending_scope_verification", "sourceSha256": "e" * 64,
            "scriptFingerprint": decisions.GROUP_ATTACK_SCRIPT_FINGERPRINT,
            "applied": False,
        })
        self.assertEqual(record, original)

    def test_shared_phoenix_runtime_keeps_all_eighteen_damage_calls(self):
        script = (historical_artifacts('7961faf2-4336-4922-8a3f-540e8a8e1e68') / 'raw/war3map.j').read_text(encoding='utf-8-sig')
        rules = towers._dynamic_attack_type_rules(script)
        functions = {name for value in rules.values() for name in value["_execution_functions"]}
        index = mechanisms.extract_mechanisms(script, towers._jass_functions, towers.split_arguments, towers._balanced_call_arguments, shared_functions=functions)
        rows = [row for name in functions for row in index[f"runtime:{name}"] if row["role"] == "combat"]
        self.assertEqual(len(rows), 18)
        self.assertTrue(any("Qj+QV" in row["operations"][0]["expression"] for row in rows))
        self.assertTrue(any(any("GetRandomInt" in item for item in row["conditions"]) for row in rows))

    def test_mana_state_change_is_configuration_not_damage(self):
        row = extract(fixture("call SetUnitState(u,UNIT_STATE_MANA,0)"))["A001"][0]
        self.assertEqual(row["role"], "configuration")

    def test_stage_path_must_not_point_at_formal_data_or_packaging_root(self):
        import reparse_history
        for path in (ROOT / "app_data", ROOT / ".packaging", ROOT / ".packaging/../app_data"):
            with self.assertRaises(ValueError):
                reparse_history.guarded_stage(path)

    def test_stage_resume_rejects_changed_source_and_implicit_overwrite(self):
        import reparse_history
        with tempfile.TemporaryDirectory() as temporary:
            fixture_root = Path(temporary)
            stage = fixture_root / ".packaging" / "work" / "managed" / "resume-fixture" / "data"
            stage.mkdir(parents=True)
            (stage.parent / ".lifecycle.json").write_text(
                json.dumps({"workspaceId": "resume-fixture", "kind": "TEMP", "state": "running"}),
                encoding="utf-8",
            )
            (stage / "reparse-report.json").write_text(json.dumps({"parserVersion": "41", "codeHashes": {}, "maps": []}), encoding="utf-8")
            with patch.object(reparse_history, "ROOT", fixture_root), patch.object(reparse_history, "inventory", return_value=[]):
                with self.assertRaisesRegex(ValueError, "requires --resume"):
                    reparse_history.stage_history(stage, execute=True)
                with self.assertRaisesRegex(ValueError, "different source code"):
                    reparse_history.stage_history(stage, execute=True, resume=True)

    def test_reviewed_configuration_keeps_parameters_but_marks_absent_direct_damage(self):
        record = {"skill_id": "A0WU", "actual_data": {"damage": "未找到", "damage_type": "未找到"}, "comparison_fields": {}, "abilities": [], "expected_fields": ["damage", "resource_cost"], "unresolved_fields": ["damage"], "review_notes": [],
                  "mechanism_contract": {"mechanisms": [{"role": "configuration", "bindingRole": "primary"}]}}
        decisions.apply_source_decisions(record, "h073", decisions.LATEST_CONFIRMED_MAP, towers._object_damage_evidence)
        self.assertEqual(record["actual_data"]["damage"], "不适用（配置/升级按钮）")
        self.assertEqual(record["expected_fields"], ["resource_cost"])
        self.assertEqual(record["unresolved_fields"], [])


if __name__ == "__main__":
    unittest.main()
