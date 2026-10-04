import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from mammoth_damage_text import resolve_mammoth_damage


class MammothDamageTextTests(unittest.TestCase):
    def test_v902_renamed_function_retains_formula_and_rejects_changed_branch(self):
        source = (ROOT / 'tests/fixtures/comparison-data-repair/mammoth-v902.j').read_text(encoding='utf-8')
        values = resolve_mammoth_damage(source)
        self.assertEqual(set(values), {'A0M8', 'A0MA'})
        self.assertIn('15%概率造成基础伤害 × 8', values['A0M8']['text'])
        self.assertIn('否则造成随机伤害', values['A0MA']['text'])
        changed = source.replace('<=15 then', '<=16 then')
        self.assertNotEqual(changed, source)
        self.assertEqual(resolve_mammoth_damage(changed), {})

    def test_registered_versions_have_separate_attribute_formulas(self):
        paths = list((ROOT / 'app_data/maps').glob('*/artifacts/raw/war3map.j'))
        self.assertTrue(paths)
        for path in paths:
            with self.subTest(map=path.parts[-4]):
                values = resolve_mammoth_damage(path.read_text(encoding='utf-8'))
                self.assertEqual(set(values), {'A0M8', 'A0MA'})
                self.assertIn('基础敏捷', values['A0M8']['text'])
                self.assertIn('基础智力', values['A0MA']['text'])
                self.assertIn('随机伤害 = 1～基础伤害', values['A0MA']['text'])
                for value in values.values():
                    self.assertNotIn('玩家系数', value['text'])
                    self.assertIn('结算后记录', value['text'])
                    self.assertGreater(len(value['source_lines']), 5)

    def test_latest_multipliers_and_changed_script_fallback(self):
        path = ROOT / 'app_data/maps/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3map.j'
        source = path.read_text(encoding='utf-8')
        values = resolve_mammoth_damage(source)
        self.assertIn('× 150 × 原始塔数量（最多8座）+ 100', values['A0M8']['text'])
        self.assertIn('15%概率造成基础伤害 × 8', values['A0M8']['text'])
        self.assertIn('5%概率造成随机伤害 × 20', values['A0MA']['text'])
        self.assertEqual(resolve_mammoth_damage(source.replace('*150.*I2R(', '*151.*I2R(')), {})
        self.assertEqual(resolve_mammoth_damage(''), {})


if __name__ == '__main__':
    unittest.main()
