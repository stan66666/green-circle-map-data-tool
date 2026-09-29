import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "import_map_version.py"


def load_importer():
    spec = importlib.util.spec_from_file_location("import_map_version", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class ImportMapVersionTest(unittest.TestCase):
    def test_search_index_records_include_version_and_required_fields(self):
        importer = load_importer()
        records = importer.build_search_index(
            "测试地图_20260701",
            {
                "clean_monsters": [
                    {
                        "波次": "45",
                        "怪物名称": "螃蟹",
                        "攻击力": "2-2",
                        "攻击类型": "攻城",
                        "生命值": "40000",
                        "护甲类型": "魔法",
                        "是否Boss/特殊怪": "",
                        "备注": "需要人工核对",
                    }
                ],
                "clean_capture": [],
                "clean_pets": [],
                "hero_towers": [],
                "growth_towers": [],
                "raw_abilities": [
                    {
                        "技能ID": "A000",
                        "技能名": "测试技能",
                        "提示": "提示",
                        "说明": "说明",
                        "来源文件": "Units/AbilityData.slk",
                    }
                ],
                "announcements": [
                    {
                        "标题": "更新公告",
                        "内容": "新增小骷髅穿刺伤害",
                        "来源文件": "war3map.wts",
                        "脚本行": "",
                    }
                ],
            },
        )

        self.assertEqual(len(records), 3)
        for record in records:
            self.assertEqual(record["version"], "测试地图_20260701")
            for key in [
                "data_type",
                "name",
                "wave",
                "attack",
                "attack_type",
                "hp",
                "armor_type",
                "skill_mechanism",
                "source_file",
                "note",
            ]:
                self.assertIn(key, record)
            self.assertIn("search_text", record)
        announcement = next(record for record in records if record["data_type"] == "更新公告")
        self.assertEqual(announcement["name"], "更新公告")
        self.assertIn("小骷髅", announcement["skill_mechanism"])

    def test_search_index_includes_hero_and_growth_towers(self):
        importer = load_importer()
        records = importer.build_search_index(
            "测试地图_20260702",
            {
                "clean_monsters": [],
                "raw_monsters": [],
                "clean_capture": [],
                "clean_pets": [],
                "raw_abilities": [],
                "announcements": [],
                "hero_towers": [
                    {
                        "单位ID": "h08O",
                        "名称": "地狱火",
                        "生命值": "80808",
                        "护甲类型": "魔法",
                        "攻击力": "8-10",
                        "攻击类型": "普通",
                        "攻击间隔": "1",
                        "攻击范围": "700",
                        "技能/机制": "英雄卷轴(I030)随机池；技能: A04B, A04D",
                        "来源文件": "war3map.j; Units/Unit*.slk",
                        "备注": "疑似由英雄卷轴脚本识别",
                    }
                ],
                "growth_towers": [
                    {
                        "单位ID": "h02S",
                        "名称": "剑圣塔1级",
                        "生命值": "80000",
                        "护甲类型": "魔法",
                        "攻击力": "50-50",
                        "攻击类型": "普通",
                        "攻击间隔": "0.8",
                        "攻击范围": "700",
                        "技能/机制": "成长塔绑定(Qf=1)",
                        "来源文件": "war3map.j; Units/Unit*.slk",
                        "备注": "疑似由号令卷轴/绑定成长塔脚本识别",
                    }
                ],
            },
        )

        by_type = {record["data_type"]: record for record in records}
        self.assertIn("英雄塔", by_type)
        self.assertIn("成长塔", by_type)
        self.assertEqual(by_type["英雄塔"]["name"], "地狱火")
        self.assertEqual(by_type["成长塔"]["attack"], "50-50")
        self.assertIn("I030", by_type["英雄塔"]["search_text"])

    def test_build_tower_skill_rows_expands_each_tower_skill_with_values(self):
        importer = load_importer()
        rows = importer.build_tower_skill_rows(
            tower_rows=[
                {
                    "分类": "成长塔",
                    "单位ID": "h02S",
                    "名称": "剑圣塔1级",
                    "生命值": "80000",
                    "攻击力": "50-50",
                    "攻击类型": "普通",
                }
            ],
            unit_ability_rows={
                "h02S": {
                    "abilList": "A01V,A04D,Avul",
                    "heroAbilList": "",
                }
            },
            ability_rows=[
                {
                    "技能ID": "A01V",
                    "技能名": "强击光环",
                    "提示": "提高附近单位攻击",
                    "说明": "增加远程攻击力",
                    "来源文件": "Units/AbilityData.slk",
                },
                {
                    "技能ID": "A04D",
                    "技能名": "通用技能",
                    "提示": "",
                    "说明": "",
                    "来源文件": "Units/AbilityData.slk",
                },
            ],
            ability_data={
                "A01V": {
                    "alias": "A01V",
                    "code": "AEar",
                    "Cool1": "1.5",
                    "Area1": "10.0",
                    "DataA1": "0.2",
                    "DataA2": "0.35",
                    "targs1": "friend,self",
                },
                "A04D": {"alias": "A04D", "code": "Absk", "Cool1": "2.0"},
            },
            ability_mods={
                "A01V": {
                    "Ear1": [
                        {"level": "5", "value": "0.65"},
                        {"level": "6", "value": "0.8"},
                    ]
                }
            },
            script_refs={
                "A01V": [
                    {
                        "line": "1234",
                        "text": "call UnitDamageTargetBJ(... 伤害公式 ...)",
                    }
                ]
            },
        )

        primary = next(row for row in rows if row["技能ID"] == "A01V")
        self.assertEqual(primary["塔类型"], "成长塔")
        self.assertEqual(primary["塔名"], "剑圣塔1级")
        self.assertIn("强击光环", primary["技能名/模板"])
        self.assertIn("DataA1=0.2", primary["伤害/数值"])
        self.assertIn("Ear1[5]=0.65", primary["伤害/数值"])
        self.assertEqual(primary["冷却"], "1:1.5")
        self.assertEqual(primary["范围"], "Area1=10")
        self.assertEqual(primary["目标"], "targs1=friend,self")
        self.assertIn("1234", primary["脚本公式"])
        self.assertEqual({row["技能ID"] for row in rows}, {"A01V"})

    def test_builder_controls_are_never_exported_as_tower_skills(self):
        importer = load_importer()

        rows = importer.build_tower_skill_rows(
            tower_rows=[{"单位ID": "h001", "名称": "test"}],
            unit_ability_rows={
                "h001": {"abilList": "A03C,A04B,A04C,A04D,A100", "heroAbilList": ""}
            },
            ability_rows=[
                {"技能ID": ability_id, "技能名": ability_id}
                for ability_id in ["A03C", "A04B", "A04C", "A04D", "A100"]
            ],
            ability_data={},
            ability_mods={},
            script_refs={},
        )

        self.assertEqual([row["技能ID"] for row in rows], ["A100"])

    def test_search_index_includes_clean_skill_records_without_script_evidence(self):
        importer = load_importer()
        records = importer.build_search_index(
            "测试地图_塔技能",
            {
                "clean_monsters": [],
                "raw_monsters": [],
                "clean_capture": [],
                "clean_pets": [],
                "raw_abilities": [],
                "announcements": [],
                "hero_towers": [],
                "growth_towers": [],
                "skill_clean": [
                    {
                        "数据归属": "成长塔",
                        "所属单位": "剑圣塔1级",
                        "单位ID": "h02S",
                        "技能ID": "A01V",
                        "技能名": "强击光环 / AEar",
                        "技能说明": "增加远程攻击力",
                        "伤害/数值": "DataA1=0.2；Ear1[5]=0.65",
                        "冷却": "1:1.5",
                        "范围": "Area1=10",
                        "目标": "targs1=friend,self",
                        "备注": "脚本证据见高级模式",
                    }
                ],
                "tower_skills": [
                    {
                        "塔类型": "成长塔",
                        "单位ID": "h02S",
                        "塔名": "剑圣塔1级",
                        "技能ID": "A01V",
                        "技能名/模板": "强击光环 / AEar",
                        "技能说明": "增加远程攻击力",
                        "伤害/数值": "DataA1=0.2；Ear1[5]=0.65",
                        "冷却": "1:1.5",
                        "范围": "Area1=10",
                        "目标": "targs1=friend,self",
                        "脚本公式": "1234: call UnitDamageTargetBJ(...)",
                        "来源": "Units/AbilityData.slk; war3map.w3a",
                        "可信度": "中",
                    }
                ],
            },
        )

        skill = next(record for record in records if record["data_type"] == "技能")
        self.assertEqual(skill["name"], "剑圣塔1级 - 强击光环 / AEar")
        self.assertEqual(skill["unit_id"], "h02S")
        self.assertEqual(skill["ability_id"], "A01V")
        self.assertIn("Ear1[5]=0.65", skill["attack"])
        self.assertNotIn("call UnitDamageTargetBJ", json.dumps(records, ensure_ascii=False))
        self.assertNotIn("塔技能", {record["data_type"] for record in records})

    def test_build_mvp_tables_splits_clean_data_from_script_evidence(self):
        importer = load_importer()
        mvp = importer.build_mvp_tables(
            {
                "clean_monsters": [
                    {"波次": "1", "怪物名称": "强盗", "攻击力": "1-2", "攻击类型": "普通"}
                ],
                "raw_monsters": [
                    {"波次": "1", "名称": "强盗", "单位ID": "n001", "脚本行": "100"}
                ],
                "hero_towers": [
                    {
                        "分类": "英雄塔",
                        "单位ID": "h08O",
                        "名称": "地狱火",
                        "攻击力": "8-10",
                        "攻击类型": "普通",
                        "脚本行": "32774",
                    }
                ],
                "growth_towers": [],
                "tower_skills": [
                    {
                        "塔类型": "英雄塔",
                        "单位ID": "h08O",
                        "塔名": "地狱火",
                        "技能ID": "A04B",
                        "技能名/模板": "AHtc",
                        "伤害/数值": "DataA1=10",
                        "脚本公式": "1234: call UnitDamageTargetBJ(...)",
                    },
                    {
                        "塔类型": "英雄塔",
                        "单位ID": "h08O",
                        "塔名": "地狱火",
                        "技能ID": "脚本",
                        "技能名/模板": "脚本技能/伤害公式",
                        "伤害/数值": "5678: call UnitDamageTargetBJ(...)",
                        "脚本公式": "5678: call UnitDamageTargetBJ(...)",
                    },
                ],
                "raw_abilities": [],
                "announcements": [
                    {"标题": "更新公告", "内容": "1.测试更新", "来源文件": "war3map.w3i", "脚本行": "全文文字扫描"}
                ],
            }
        )

        self.assertEqual(len(mvp["monster_clean"]), 1)
        self.assertEqual(len(mvp["tower_clean"]), 1)
        self.assertEqual(len(mvp["skill_clean"]), 1)
        self.assertEqual(mvp["skill_clean"][0]["技能ID"], "A04B")
        clean_text = json.dumps(
            {
                "monster_clean": mvp["monster_clean"],
                "tower_clean": mvp["tower_clean"],
                "skill_clean": mvp["skill_clean"],
                "update_notice": mvp["update_notice"],
            },
            ensure_ascii=False,
        )
        self.assertNotIn("call UnitDamageTargetBJ", clean_text)
        self.assertTrue(any("call UnitDamageTargetBJ" in row.get("JASS代码片段", "") for row in mvp["script_evidence"]))

    def test_write_tables_creates_mvp_table_files(self):
        importer = load_importer()

        class FakeAnalyzer:
            def write_excel_workbook(self, *_args, **_kwargs):
                return None

        with TemporaryDirectory() as temp_dir:
            tables_dir = Path(temp_dir)
            importer.write_tables(
                FakeAnalyzer(),
                tables_dir,
                {
                    "raw_monsters": [],
                    "clean_monsters": [],
                    "clean_capture": [],
                    "clean_pets": [],
                    "hero_towers": [],
                    "growth_towers": [],
                    "tower_skills": [],
                    "raw_abilities": [],
                    "announcements": [],
                },
            )

            for name in [
                "monster_clean.csv",
                "tower_clean.csv",
                "skill_clean.csv",
                "update_notice.csv",
                "script_evidence.csv",
            ]:
                self.assertTrue((tables_dir / name).exists(), name)

    def test_write_tower_profiles_for_version_uses_version_output_dirs(self):
        importer = load_importer()

        class FakeExtractor:
            @staticmethod
            def generate_tower_profiles(analyzer, raw_dir, tables, version, profiles_dir, tables_dir):
                self.assertEqual(version, "test_version")
                self.assertEqual(raw_dir.name, "raw")
                self.assertEqual(profiles_dir.name, "tower_profiles")
                self.assertEqual(tables_dir.name, "tables")
                profiles_dir.mkdir(parents=True, exist_ok=True)
                tables_dir.mkdir(parents=True, exist_ok=True)
                return {
                    "profile_count": 1,
                    "hero_tower_count": 1,
                    "growth_tower_count": 0,
                    "unknown_tower_count": 0,
                    "manual_review_count": 1,
                    "tower_profiles_index_rows": 1,
                    "tower_skill_bindings_rows": 1,
                    "tower_skill_raw_rows": 3,
                }

        importer.load_tower_profile_extractor = lambda: FakeExtractor

        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "test_version"
            (version_dir / "raw").mkdir(parents=True)
            result = importer.write_tower_profiles_for_version(None, version_dir, {})

        self.assertEqual(result["profile_count"], 1)
        self.assertEqual(result["tower_skill_raw_rows"], 3)

    def test_build_tower_script_skill_rows_adds_unit_specific_formula_rows(self):
        importer = load_importer()
        rows = importer.build_tower_script_skill_rows(
            tower_rows=[
                {
                    "分类": "英雄塔",
                    "单位ID": "h08O",
                    "名称": "地狱火",
                    "生命值": "80808",
                }
            ],
            unit_script_refs={
                "h08O": [
                    {
                        "line": "47628",
                        "text": "call UnitDamageTargetBJ(GetTriggerUnit(), GetEnumUnit(), 5000)",
                    }
                ]
            },
        )

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["塔类型"], "英雄塔")
        self.assertEqual(rows[0]["技能ID"], "脚本")
        self.assertIn("地狱火", rows[0]["塔名"])
        self.assertIn("47628", rows[0]["脚本公式"])
        self.assertEqual(rows[0]["可信度"], "中：脚本命中单位ID和伤害/成长关键词，需人工核对触发条件")

    def test_extract_growth_tower_refs_reads_qf_binding_script(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function test takes nothing returns nothing\n"
                "set Qf[GetConvertedPlayerId(GetTriggerPlayer())]=nS(GetTriggerPlayer(),\"bd\")\n"
                "if Qf[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303253,-1,GetTriggerPlayer())\n"
                "endif\n"
                "call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,\"未绑定成长塔,号令失败\")\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(len(refs), 1)
        self.assertEqual(refs[0]["unit_id"], "h02S")
        self.assertEqual(refs[0]["binding_no"], "1")
        self.assertEqual(refs[0]["script_line"], "4")

    def test_extract_growth_tower_refs_follows_obfuscated_persistence_function(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function save takes nothing returns nothing\n"
                "call nR(GetTriggerPlayer(),\"bd2\",Hc[GetConvertedPlayerId(GetTriggerPlayer())])\n"
                "endfunction\n"
                "function unlock takes nothing returns nothing\n"
                "set Hc[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,1)\n"
                "if Hc[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303253,-1,GetTriggerPlayer())\n"
                "endif\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual([item["unit_id"] for item in refs], ["h02S"])

    def test_extract_growth_tower_refs_keeps_legacy_binding_branch_after_state_indirection(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function persist takes player p,integer value returns nothing\n"
                "set Pending[GetPlayerId(p)+1]=value\n"
                "endfunction\n"
                "function unlock takes nothing returns nothing\n"
                "set GrowthChoice[GetConvertedPlayerId(GetTriggerPlayer())]=LoadedChoice[GetConvertedPlayerId(GetTriggerPlayer())]\n"
                "if GrowthChoice[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303253,-1,GetTriggerPlayer())\n"
                "endif\n"
                "if GrowthChoice[GetConvertedPlayerId(GetTriggerPlayer())]==2 then\n"
                "call SetPlayerTechMaxAllowedSwap($6E303431,-1,GetTriggerPlayer())\n"
                "endif\n"
                "call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,\"未绑定成长塔,号令失败\")\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(
            [(item["unit_id"], item["binding_no"]) for item in refs],
            [("h02S", "1"), ("n041", "2")],
        )

    def test_extract_growth_tower_refs_follows_random_pool_when_variable_name_changes(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        tower_ids = [
            "h02S",
            "n041",
            "n03I",
            "n01T",
            "n069",
            "n00W",
            "n05Q",
            "h03C",
            "h043",
            "h046",
            "h03U",
            "n02F",
            "h00Z",
            "h01Y",
            "n009",
            "n06N",
            "n078",
        ]
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            lines = [
                "function test takes nothing returns nothing",
                "set Qh[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,17)",
                "call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,\"未绑定成长塔,号令失败\")",
            ]
            for binding_no, tower_id in enumerate(tower_ids, start=1):
                literal = "$" + tower_id.encode("latin1").hex().upper()
                lines.extend(
                    [
                        f"if Qh[GetConvertedPlayerId(GetTriggerPlayer())]=={binding_no} then",
                        f"call SetPlayerTechMaxAllowedSwap({literal},-1,GetTriggerPlayer())",
                        "endif",
                    ]
                )
            lines.append("endfunction")
            script.write_text("\n".join(lines) + "\n", encoding="utf-8")

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(len(refs), 17)
        self.assertEqual(refs[0]["unit_id"], "h02S")
        self.assertEqual(refs[0]["binding_no"], "1")
        self.assertEqual(refs[-1]["unit_id"], "n078")
        self.assertEqual(refs[-1]["binding_no"], "17")

    def test_extract_growth_tower_refs_accepts_new_pool_size_from_map_script(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        tower_ids = ["h02S", *[f"n{index:03d}" for index in range(1, 18)]]
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            lines = [
                "function test takes nothing returns nothing",
                "set NewGrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,18)",
                "call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,\"未绑定成长塔,号令失败\")",
            ]
            for binding_no, tower_id in enumerate(tower_ids, start=1):
                literal = "$" + tower_id.encode("latin1").hex().upper()
                lines.extend(
                    [
                        f"if NewGrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]=={binding_no} then",
                        f"call SetPlayerTechMaxAllowedSwap({literal},-1,GetTriggerPlayer())",
                        "endif",
                    ]
                )
            lines.append("endfunction")
            script.write_text("\n".join(lines) + "\n", encoding="utf-8")

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(len(refs), 18)
        self.assertEqual(refs[-1]["unit_id"], "n017")
        self.assertEqual(refs[-1]["binding_no"], "18")

    def test_extract_growth_tower_refs_joins_player_helper_branch(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function choose takes nothing returns nothing\n"
                "set GrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,3)\n"
                "call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,\"未绑定成长塔,号令失败\")\n"
                "if GrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303031,-1,GetTriggerPlayer())\n"
                "endif\n"
                "if GrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]==2 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303032,-1,GetTriggerPlayer())\n"
                "endif\n"
                "endfunction\n"
                "function helper takes player p returns nothing\n"
                "if Ready or GrowthPool[GetPlayerId(p)+1]==3 then\n"
                "call SetPlayerTechMaxAllowed(p,$68303033,-1)\n"
                "endif\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(
            [(item["unit_id"], item["binding_no"]) for item in refs],
            [("h001", "1"), ("h002", "2"), ("h003", "3")],
        )

    def test_extract_growth_tower_refs_rejects_unrelated_complete_random_pool(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function test takes nothing returns nothing\n"
                "set OtherPool[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,2)\n"
                "if OtherPool[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303030,-1,GetTriggerPlayer())\n"
                "endif\n"
                "if OtherPool[GetConvertedPlayerId(GetTriggerPlayer())]==2 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303031,-1,GetTriggerPlayer())\n"
                "endif\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(refs, [])

    def test_extract_growth_tower_refs_excludes_verified_support_evolutions(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function evolve takes nothing returns nothing\n"
                "call nI(GetTriggerUnit(),$68303339,bj_UNIT_STATE_METHOD_DEFAULTS)\n"
                "call nI(GetTriggerUnit(),$68303548,bj_UNIT_STATE_METHOD_DEFAULTS)\n"
                "call nI(GetTriggerUnit(),$68303344,bj_UNIT_STATE_METHOD_DEFAULTS)\n"
                "call nI(GetTriggerUnit(),$68303547,bj_UNIT_STATE_METHOD_DEFAULTS)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_growth_tower_refs(analyzer, script)

        self.assertEqual(refs, [])

    def test_extract_classified_tower_refs_keeps_other_pools_and_support_evolutions(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function growth takes nothing returns nothing\n"
                "set GrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,1)\n"
                "call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,\"未绑定成长塔\")\n"
                "if GrowthPool[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303253,-1,GetTriggerPlayer())\n"
                "endif\n"
                "endfunction\n"
                "function other takes nothing returns nothing\n"
                "set OtherPool[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,2)\n"
                "if OtherPool[GetConvertedPlayerId(GetTriggerPlayer())]==1 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303030,-1,GetTriggerPlayer())\n"
                "endif\n"
                "if OtherPool[GetConvertedPlayerId(GetTriggerPlayer())]==2 then\n"
                "call SetPlayerTechMaxAllowedSwap($68303031,-1,GetTriggerPlayer())\n"
                "endif\n"
                "endfunction\n"
                "function evolve takes nothing returns nothing\n"
                "call nI(GetTriggerUnit(),$68303339,bj_UNIT_STATE_METHOD_DEFAULTS)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_classified_tower_refs(analyzer, script)

        self.assertEqual(
            [item["unit_id"] for item in refs],
            ["h000", "h001", "h039"],
        )

    def test_classified_support_evolutions_are_kept_when_unit_definitions_exist(self):
        importer = load_importer()

        refs = importer.ensure_classified_evolution_refs(
            [],
            {
                "h039": {"unitUIID": "custom_h039"},
                "h05H": {"unitUIID": "custom_h05H"},
                "h03D": {"unitUIID": "custom_h03D"},
                "h05G": {"unitUIID": "custom_h05G"},
            },
            {},
            {},
            {},
            {},
        )

        self.assertEqual(
            [item["unit_id"] for item in refs],
            ["h039", "h05H", "h03D", "h05G"],
        )
        self.assertTrue(
            all(item["binding_source"] == "evolution_unit_definition" for item in refs),
        )

    def test_extract_item_unlock_refs_follows_trigger_condition_to_action(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function Cond takes nothing returns boolean\n"
                "return GetItemTypeId(GetManipulatedItem())==$49303330\n"
                "endfunction\n"
                "function Act takes nothing returns nothing\n"
                "call SetPlayerTechMaxAllowedSwap($6830384F,-1,GetTriggerPlayer())\n"
                "endfunction\n"
                "function Init takes nothing returns nothing\n"
                "call TriggerAddCondition(aa,Condition(function Cond))\n"
                "call TriggerAddAction(aa,function Act)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_item_unlock_refs(analyzer, script, "I030", "英雄卷轴")

        self.assertEqual(len(refs), 1)
        self.assertEqual(refs[0]["unit_id"], "h08O")
        self.assertEqual(refs[0]["script_line"], "5")

    def test_extract_item_unlock_refs_keeps_new_hero_added_to_same_scroll_pool(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function Cond takes nothing returns boolean\n"
                "return GetItemTypeId(GetManipulatedItem())==$49303330\n"
                "endfunction\n"
                "function Act takes nothing returns nothing\n"
                "call SetPlayerTechMaxAllowedSwap($6830384F,-1,GetTriggerPlayer())\n"
                "call SetPlayerTechMaxAllowedSwap($684E4557,-1,GetTriggerPlayer())\n"
                "endfunction\n"
                "function Init takes nothing returns nothing\n"
                "call TriggerAddCondition(aa,Condition(function Cond))\n"
                "call TriggerAddAction(aa,function Act)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_item_unlock_refs(analyzer, script, "I030", "英雄卷轴")

        self.assertEqual([ref["unit_id"] for ref in refs], ["h08O", "hNEW"])

    def test_confirmed_alchemist_build_chain_is_added_as_direct_hero_tower(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function BuildAlchemist takes nothing returns nothing\n"
                "if CountUnitsInGroup(m8($48303557))==0 and CountUnitsInGroup(m8($68303558))==0 then\n"
                "call CreateNUnitsAtLoc(1,$68303558,GetTriggerPlayer(),Zc,bj_UNIT_FACING)\n"
                "call CreateNUnitsAtLoc(1,$48303557,GetTriggerPlayer(),Zc,bj_UNIT_FACING)\n"
                "endif\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_confirmed_direct_hero_refs(
                analyzer,
                script,
                {
                    "h05X": {
                        "Name": "炼金",
                        "Tip": "炼金塔（需要10点成就）",
                    }
                },
                {"H05W": {"abilList": "A0N8,A0N9,A0NA,A0NC"}},
            )

        self.assertEqual([ref["unit_id"] for ref in refs], ["h05X"])
        self.assertEqual(refs[0]["combat_unit_id"], "H05W")
        self.assertEqual(refs[0]["script_line"], "3")

    def test_confirmed_direct_hero_rule_does_not_backfill_moon_goddess(self):
        importer = load_importer()
        analyzer = importer.load_analyzer()
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            script.write_text(
                "function BuildMoon takes nothing returns nothing\n"
                "call CreateNUnitsAtLoc(1,$68303937,GetTriggerPlayer(),Zc,bj_UNIT_FACING)\n"
                "call CreateNUnitsAtLoc(1,$48303936,GetTriggerPlayer(),Zc,bj_UNIT_FACING)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = importer.extract_confirmed_direct_hero_refs(
                analyzer,
                script,
                {"h097": {"Name": "月之女神", "Tip": "月之女神"}},
                {"H096": {"abilList": "A0VV,A0VE"}},
            )

        self.assertEqual(refs, [])

    def test_extract_announcement_rows_keeps_only_update_intro_blocks(self):
        importer = load_importer()
        with TemporaryDirectory() as temp_dir:
            raw_dir = Path(temp_dir)
            (raw_dir / "war3map.wts").write_text(
                "STRING 0\n{\n【更新简介】\n1.新增小骷髅穿刺伤害\n}\n"
                "STRING 1\n{\n最新版本请到平台下载\n}\n",
                encoding="utf-8",
            )
            (raw_dir / "war3map.j").write_text(
                'call DisplayTimedTextToForce(GetPlayersAll(),5.,"|cffff0303攻略可以到公众号查看|r")\n',
                encoding="utf-8",
            )

            rows = importer.extract_announcement_rows(raw_dir)

            contents = "\n".join(row["内容"] for row in rows)
            self.assertIn("新增小骷髅穿刺伤害", contents)
            self.assertNotIn("公众号", contents)
            self.assertNotIn("平台下载", contents)
            self.assertTrue(all("|c" not in row["内容"] and "|r" not in row["内容"] for row in rows))

    def test_extract_announcement_rows_reads_loading_text_from_w3i(self):
        importer = load_importer()
        with TemporaryDirectory() as temp_dir:
            raw_dir = Path(temp_dir)
            (raw_dir / "war3map.w3i").write_bytes(
                (
                    "\x00loadingscreen.mdx\x00"
                    "|cffff0303【更新简介】|r\r\n"
                    "1.本版本更新无尽与段位\r\n"
                    "2.加强月之女神精灵守卫伤害为[智力*智力+攻击力*4]\r\n"
                    "\r\n[带新成就：不属于公告主体]"
                ).encode("utf-8")
            )

            rows = importer.extract_announcement_rows(raw_dir)

            self.assertEqual(len(rows), 1)
            self.assertIn("【更新简介】", rows[0]["内容"])
            self.assertIn("本版本更新无尽与段位", rows[0]["内容"])
            self.assertNotIn("带新成就", rows[0]["内容"])
            self.assertEqual(rows[0]["来源文件"], "war3map.w3i")
            self.assertEqual(rows[0]["可信度"], "载入界面文字，需人工核对")

    def test_annotate_version_changes_marks_newer_changed_monsters(self):
        importer = load_importer()
        records = [
            {
                "version": "地图_20260701_100000",
                "data_type": "怪物",
                "name": "小骷髅",
                "wave": "21",
                "attack": "10-11",
                "attack_type": "普通",
                "attack_interval": "1.35",
                "hp": "100",
                "armor_type": "物理",
                "skill_mechanism": "",
            },
            {
                "version": "地图_20260702_100000",
                "data_type": "怪物",
                "name": "小骷髅",
                "wave": "21",
                "attack": "10-11",
                "attack_type": "穿刺",
                "attack_interval": "1.20",
                "hp": "100",
                "armor_type": "物理",
                "skill_mechanism": "",
            },
        ]

        marked = importer.annotate_version_changes(records)

        newer = next(row for row in marked if row["version"] == "地图_20260702_100000")
        older = next(row for row in marked if row["version"] == "地图_20260701_100000")
        self.assertEqual(newer["is_changed"], "1")
        self.assertEqual(newer["change_status"], "变更")
        self.assertEqual(newer["compare_base_version"], "地图_20260701_100000")
        self.assertIn("攻击类型: 普通 -> 穿刺", newer["change_summary"])
        self.assertIn("攻击间隔: 1.35 -> 1.20", newer["change_summary"])
        self.assertNotEqual(older.get("is_changed"), "1")

    def test_map_file_time_takes_priority_for_version_order(self):
        importer = load_importer()
        records = [
            {
                "version": "qcloud_20191566_20260701_213138",
                "data_type": "怪物",
                "name": "螃蟹",
                "wave": "45",
                "attack": "2-2",
                "attack_type": "攻城",
                "attack_interval": "1.35",
            },
            {
                "version": "qcloud_20190979_20260701_223749",
                "data_type": "怪物",
                "name": "螃蟹",
                "wave": "45",
                "attack": "1-1",
                "attack_type": "普通",
                "attack_interval": "1.35",
            },
        ]

        version_entries = [
            {
                "version": "qcloud_20191566_20260701_213138",
                "source_modified_timestamp": 100,
            },
            {
                "version": "qcloud_20190979_20260701_223749",
                "source_modified_timestamp": 200,
            },
        ]

        marked = importer.annotate_version_changes(records, version_entries)

        newer = next(row for row in marked if row["version"].startswith("qcloud_20190979"))
        older = next(row for row in marked if row["version"].startswith("qcloud_20191566"))
        self.assertEqual(newer["is_changed"], "1")
        self.assertIn("攻击类型: 攻城 -> 普通", newer["change_summary"])
        self.assertNotEqual(older.get("is_changed"), "1")

    def test_annotate_version_changes_marks_tower_changes(self):
        importer = load_importer()
        records = [
            {
                "version": "地图_旧",
                "data_type": "英雄塔",
                "unit_id": "h08O",
                "name": "地狱火",
                "attack": "8-10",
                "attack_type": "普通",
                "attack_interval": "1",
                "attack_range": "700",
                "hp": "80808",
                "armor_type": "魔法",
                "skill_mechanism": "A04B",
            },
            {
                "version": "地图_新",
                "data_type": "英雄塔",
                "unit_id": "h08O",
                "name": "地狱火",
                "attack": "10-12",
                "attack_type": "普通",
                "attack_interval": "1",
                "attack_range": "800",
                "hp": "80808",
                "armor_type": "魔法",
                "skill_mechanism": "A04B",
            },
        ]
        versions = [
            {"version": "地图_旧", "source_modified_timestamp": 100},
            {"version": "地图_新", "source_modified_timestamp": 200},
        ]

        marked = importer.annotate_version_changes(records, versions)

        newer = next(row for row in marked if row["version"] == "地图_新")
        self.assertEqual(newer["is_changed"], "1")
        self.assertIn("攻击力: 8-10 -> 10-12", newer["change_summary"])
        self.assertIn("攻击范围: 700 -> 800", newer["change_summary"])

    def test_global_index_merges_version_indexes_without_touching_versions(self):
        importer = load_importer()
        with TemporaryDirectory() as temp_dir:
            data_dir = Path(temp_dir) / "data"
            first = data_dir / "versions" / "v1" / "index"
            second = data_dir / "versions" / "v2" / "index"
            first.mkdir(parents=True)
            second.mkdir(parents=True)
            (first / "search_index.json").write_text(
                json.dumps([{"version": "v1", "name": "螃蟹"}], ensure_ascii=False),
                encoding="utf-8",
            )
            (second / "search_index.json").write_text(
                json.dumps([{"version": "v2", "name": "投刃车"}], ensure_ascii=False),
                encoding="utf-8",
            )

            total, version_count = importer.update_global_index(data_dir)

            self.assertEqual(total, 2)
            self.assertEqual(version_count, 2)
            merged = json.loads((data_dir / "index" / "search_index.json").read_text(encoding="utf-8"))
            self.assertEqual({row["version"] for row in merged}, {"v1", "v2"})
            self.assertTrue((data_dir / "index" / "search_index.js").exists())
            self.assertTrue((data_dir / "index" / "all_search_index.json").exists())
            self.assertTrue((data_dir / "index" / "all_search_index.js").exists())
            versions = json.loads((data_dir / "index" / "versions.json").read_text(encoding="utf-8"))
            self.assertEqual(len(versions), 2)
            self.assertIn("success", versions[0])
            self.assertIn("record_count", versions[0])


if __name__ == "__main__":
    unittest.main()
