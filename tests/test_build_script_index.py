import importlib.util
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_script_index.py"


def load_module():
    spec = importlib.util.spec_from_file_location("build_script_index", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class BuildScriptIndexTest(unittest.TestCase):
    def test_indexes_rawcodes_summons_damage_and_talent_refs(self):
        indexer = load_module()
        with TemporaryDirectory() as temp_dir:
            raw_dir = Path(temp_dir) / "raw"
            raw_dir.mkdir()
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function MoonGuard takes nothing returns nothing",
                        "call UnitAddAbilityBJ($41305730,GetTriggerUnit())",
                        "call CreateNUnitsAtLoc(1,$75303045,GetOwningPlayer(UF),hR,bj_UNIT_FACING)",
                        "call SetUnitState(GetLastCreatedUnit(),ConvertUnitState(18),(I2R(GetHeroInt(UF,false))*I2R(GetHeroStatBJ(bj_HEROSTAT_INT,UF,false))+GetUnitStateSwap(ConvertUnitState(18),UF)*4.)*(I2R(Oa[11])*.15+1.))",
                        "call UnitDamagePointLoc(UF,.8,150.,hL,I2R(GetHeroInt(UF,false))*(25.+I2R(Oa[7]*2+Oa[9]*1)),ATTACK_TYPE_HERO,DAMAGE_TYPE_ENHANCED)",
                        "set Ob[11]=\"|cffC0FF3E[精灵守卫]|r增加15%伤害\"",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            index = indexer.build_script_index(raw_dir)

            self.assertEqual(index["functions"][0]["name"], "MoonGuard")
            self.assertIn("A0W0", index["functions"][0]["ability_ids"])
            self.assertIn("u00E", index["functions"][0]["unit_ids"])
            self.assertIn("Oa[11]", index["functions"][0]["talent_refs"])
            self.assertIn("Oa[7]", index["functions"][0]["talent_refs"])
            self.assertIn("ATTACK_TYPE_HERO", index["functions"][0]["attack_types"])
            self.assertIn("DAMAGE_TYPE_ENHANCED", index["functions"][0]["damage_types"])
            self.assertEqual(index["rawcode_refs"]["A0W0"][0]["function"], "MoonGuard")
            self.assertEqual(index["rawcode_refs"]["u00E"][0]["line"], 3)
            self.assertEqual(indexer.rawcode_from_int_literal("$41305730"), "A0W0")


if __name__ == "__main__":
    unittest.main()
