import json
import unittest
from pathlib import Path
from historical_artifact_inputs import historical_artifacts, historical_rule_config, registered_maps


ROOT = Path(__file__).resolve().parents[1]
LATEST_MAP_ID = "5af54bd3-b387-4ed6-982d-5cc1d3e5d355"


class MonsterBasicAttackArtifactTests(unittest.TestCase):
    def load_repository(self, map_id: str) -> dict:
        path = historical_artifacts(map_id) / 'monsters/monster_repository.json'
        return json.loads(path.read_text(encoding="utf-8"))

    def test_latest_map_keeps_approved_pet_basic_attack_results(self):
        repository = self.load_repository(LATEST_MAP_ID)
        expected = {
            "even": "wandering",
            "u00K": "chance_wandering",
            "ufro": "chance_wandering",
            "nder": "wandering",
            "e004": "wandering",
            "enec": "wandering",
            "nalb": "attacks",
        }
        beastmaster = {
            row["monsterId"]: row["basicAttackAudit"]
            for row in repository["beastmasterPets"]
        }
        fumo = {
            row["monsterId"]: row["basicAttackAudit"]
            for row in repository["fumoPets"]
        }

        self.assertEqual(repository["schemaVersion"], 10)
        self.assertEqual(
            repository["audit"]["petBasicAttackStatusCounts"],
            {"attacks": 121, "wandering": 44, "chance_wandering": 13},
        )
        self.assertEqual(len(beastmaster), 178)
        self.assertEqual(len(fumo), 178)
        waves = {row['monsterId']: row for wave in repository['waves'] for row in wave['candidates']}
        pending = {'nder', 'e004', 'enec', 'nalb'}
        for unit_id in pending:
            # Old decisions lack verified exact-map capture scope. Keep each
            # original source record unresolved when its effective level is missing.
            self.assertNotIn(unit_id, beastmaster)
            self.assertNotIn(unit_id, fumo)
            self.assertIsNone(waves[unit_id]['captureEligibility']['eligible'])
            self.assertEqual(waves[unit_id]['captureEligibility']['manualDecisionStatus'], 'pending_scope_verification')
            self.assertEqual(waves[unit_id]['basicAttackAudit']['historicalManualStatus'], expected[unit_id])
            self.assertFalse(waves[unit_id]['basicAttackAudit']['manualConfirmed'])
        for unit_id, status in expected.items():
            if unit_id in pending:
                continue
            self.assertEqual(beastmaster[unit_id]["status"], status)
            self.assertEqual(fumo[unit_id]["status"], status)
        self.assertEqual(waves["nalb"]["basicAttackAudit"]["label"], "")

        pets = {row["monsterId"]: row for row in repository["beastmasterPets"]}
        odoc = pets["odoc"]
        self.assertEqual(odoc["basicAttackAudit"]["wanderingChance"], 50)
        self.assertEqual(odoc["basicAttackAudit"]["groundAttackBranchCount"], 1)
        self.assertEqual(
            [row["attackForms"][0]["operationalStatus"] for row in odoc["petAttackVariants"]],
            ["invalid", "ready"],
        )
        n083 = pets["n083"]
        self.assertEqual(
            [form["slot"] for row in n083["petAttackVariants"] for form in row["attackForms"]],
            [1],
        )

    def test_latest_map_marks_only_the_approved_special_monsters(self):
        repository = self.load_repository(LATEST_MAP_ID)
        monsters = {
            monster["monsterId"]: monster
            for wave in repository["waves"]
            for monster in wave["candidates"]
        }
        marked = {
            unit_id
            for unit_id, monster in monsters.items()
            if monster.get("isSpecialMonster") is True
        }

        self.assertEqual(
            marked,
            {
                "n090",
                "h09H",
                "o005",
                "n094",
                "nenp",
                "nalb",
                "n091",
                "n09H",
                "earc",
                "n09J",
                "n07Y",
                "n083",
                "n07J",
                "n08P",
            },
        )
        self.assertTrue(monsters["n09J"]["isSpecialMonster"])
        self.assertEqual(monsters["n09J"]["attackForms"][0]["damage"], "24001-24006")
        self.assertFalse(monsters["nbld"]["isSpecialMonster"])

        expected_chances = {
            "n090": (1, 16, "6.25%"),
            "h09H": (1, 12, "8.33%"),
            "o005": (1, 12, "8.33%"),
            "n094": (1, 8, "12.5%"),
            "nenp": (1, 24, "4.17%"),
            "n091": (1, 8, "12.5%"),
            "n09H": (1, 6, "16.67%"),
            "earc": (2, 15, "13.33%"),
            "n09J": (1, 12, "8.33%"),
            "n07Y": (1, 30, "3.33%"),
            "n083": (1, 6, "16.67%"),
            "n07J": (1, 8, "12.5%"),
            "n08P": (1, 8, "12.5%"),
            "nalb": (1, 30, "3.33%"),
        }
        for unit_id, (numerator, denominator, percent_text) in expected_chances.items():
            chance = monsters[unit_id]["appearanceChance"]
            self.assertEqual(chance["status"], "exact", unit_id)
            self.assertEqual(chance["numerator"], numerator, unit_id)
            self.assertEqual(chance["denominator"], denominator, unit_id)
            self.assertEqual(chance["percentText"], percent_text, unit_id)

    def test_latest_map_pet_random_skills_keep_complete_actual_effects(self):
        repository = self.load_repository(LATEST_MAP_ID)
        beastmaster = repository["captureRules"]["beastmaster"]["randomSkillPool"]
        fumo = repository["captureRules"]["fumo"]["randomSkillPool"]

        self.assertEqual(
            [item["name"] for item in beastmaster],
            [
                "咆哮",
                "火焰雨",
                "战争践踏",
                "雷霆一击",
                "死亡凋零",
                "腐蚀蜂群",
                "加强天赋",
                "暴风雪",
                "闪电链",
                "霜冻新星",
                "禁止陷阱",
                "腐蚀攻击",
                "重击攻击",
                "致命一击",
                "风暴之锤",
                "点金术",
                "醉酒云雾",
                "火焰吐息",
            ],
        )
        self.assertEqual([item["name"] for item in fumo], [item["name"] for item in beastmaster[:16]])
        self.assertFalse(any(item["needsManualReview"] for item in beastmaster))
        self.assertFalse(any(item["needsManualReview"] for item in fumo))

        native_damage_types = {
            skill["name"]: skill["abilities"][0]["nativeDamageTypeText"]
            for skill in beastmaster
            if skill["name"] in {"腐蚀蜂群", "闪电链", "重击攻击", "火焰吐息"}
        }
        self.assertIn("音波（Sonic）", native_damage_types["腐蚀蜂群"])
        self.assertIn("闪电（Lightning）", native_damage_types["闪电链"])
        self.assertIn("并入普通攻击", native_damage_types["重击攻击"])
        self.assertIn("音波（Sonic）", native_damage_types["火焰吐息"])
        self.assertIn("火焰（Fire）", native_damage_types["火焰吐息"])

        death_and_decay = beastmaster[4]["abilities"][0]
        self.assertIn("最大生命值的7%/10%/13%/16%/19%", death_and_decay["actualEffectText"])
        self.assertIn(
            "最大生命值的7%/10%/13%/16%/19%魔法伤害",
            death_and_decay["actualEffectText"],
        )
        self.assertNotIn("800", death_and_decay["actualEffectText"])
        self.assertNotIn("10000", death_and_decay["actualEffectText"])
        self.assertEqual(death_and_decay["scriptDamageEffects"], [])

        expected_actual_fragments = {
            "咆哮": "30%/60%/90%/120%/150%",
            "火焰雨": "300/1000/3000/6000/15000",
            "战争践踏": "25/50/75/75/75",
            "雷霆一击": "60/100/140/150/150",
            "死亡凋零": "7%/10%/13%/16%/19%",
            "腐蚀蜂群": "500/1500/7500/15000/35000",
            "加强天赋": "15000",
            "暴风雪": "6块冰片/9块冰片/12块冰片/15块冰片/18块冰片",
            "闪电链": "200/900/3000/10000/30000",
            "霜冻新星": "50/100/150/150/150",
            "禁止陷阱": "150/250/300",
            "腐蚀攻击": "护甲降低200点",
            "重击攻击": "5000点伤害",
            "致命一击": "25%概率",
            "风暴之锤": "100/225/350",
            "点金术": "0.8倍金币",
            "醉酒云雾": "30%/40%/50%/60%/70%",
            "火焰吐息": "3000/10000/30000/90000/180000",
        }
        for skill in beastmaster:
            descriptions = "|".join(item["description"] for item in skill["abilities"])
            actual_effects = "|".join(item["actualEffectText"] for item in skill["abilities"])
            self.assertNotIn("游戏内中文说明未找到", descriptions, skill["name"])
            self.assertIn(expected_actual_fragments[skill["name"]], actual_effects)
            self.assertNotIn("实际效果需要人工核对", actual_effects)
            self.assertNotIn("下方公式", actual_effects)

        fire_rain_damage = beastmaster[1]["abilities"][0]["scriptDamageEffects"][0]
        self.assertEqual(fire_rain_damage["areaText"], "1200")
        self.assertEqual(fire_rain_damage["delayText"], "0.8秒")
        self.assertEqual(
            fire_rain_damage["levelDamageText"],
            "1至5级追加伤害范围：主塔当前魔法 × 10至30/20至60/30至90/40至120/50至150。",
        )
        for rule in (beastmaster, fumo):
            for skill in rule:
                for ability in skill["abilities"]:
                    for effect in ability["scriptDamageEffects"]:
                        self.assertIn("areaText", effect, skill["name"])
                        self.assertIn("delayText", effect, skill["name"])
                        self.assertIn("levelDamageText", effect, skill["name"])

    def test_every_registered_map_has_readable_monster_audit(self):
        parser_config = historical_rule_config()
        readable_versions = {
            parser_config["parserVersion"],
            *parser_config.get("readCompatibleParserVersions", []),
        }
        registered_ids = [row['id'] for row in registered_maps()]
        for map_id in registered_ids:
            map_directory = historical_artifacts(map_id).parent
            manifest = json.loads(
                (map_directory / "artifacts" / "manifest.json").read_text(
                    encoding="utf-8"
                )
            )
            repository = self.load_repository(map_directory.name)
            missing = [
                monster["monsterId"]
                for wave in repository["waves"]
                for monster in wave["candidates"]
                if "basicAttackAudit" not in monster
            ]
            unresolved_special_chances = [
                monster["monsterId"]
                for wave in repository["waves"]
                for monster in wave["candidates"]
                if monster.get("isSpecialMonster") is True
                and (monster.get("appearanceChance") or {}).get("status") != "exact"
            ]

            # This checks the archived fixture against its original rule epoch.
            # Current application compatibility is tested separately; these
            # artifacts are not relabelled as fresh current-parser output.
            self.assertIn(manifest["parserVersion"], readable_versions, map_directory.name)
            self.assertEqual(repository["schemaVersion"], 10)
            self.assertEqual(repository["mapSha256"], manifest["mapSha256"])
            self.assertEqual(missing, [])
            self.assertEqual(unresolved_special_chances, [])


if __name__ == "__main__":
    unittest.main()
