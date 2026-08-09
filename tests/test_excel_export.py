import importlib.util
import sys
import unittest
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "analyze_w3x.py"


def load_analyzer():
    spec = importlib.util.spec_from_file_location("analyze_w3x", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def xml_root(zf, name):
    return ET.fromstring(zf.read(name))


def inline_texts(root):
    ns = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    return [
        "".join(node.itertext())
        for node in root.findall(".//x:c/x:is", ns)
    ]


class ExcelExportTest(unittest.TestCase):
    def test_clean_rows_hide_internal_fields_and_sort_for_players(self):
        analyzer = load_analyzer()
        raw_rows = [
            {
                "波次": "2",
                "波次标签": "第2波",
                "脚本类型": "多 魔法",
                "来源": "Ul刷怪",
                "脚本行": "20",
                "单位ID": "n002",
                "名称": "蜘蛛",
                "等级": "1",
                "生命": "21",
                "护甲值": "0",
                "护甲类型": "魔法",
                "移动速度": "210",
                "攻击力": "10-11",
                "攻击类型": "普通",
                "攻击间隔": "1.35",
                "攻击范围": "100",
                "武器类型": "normal",
                "目标允许": "ground",
            },
            {
                "波次": "1",
                "波次标签": "第1波",
                "脚本类型": "中 物理",
                "来源": "直接创建",
                "脚本行": "10",
                "单位ID": "n001",
                "名称": "强盗",
                "等级": "1",
                "生命": "7",
                "护甲值": "0",
                "护甲类型": "物理",
                "移动速度": "200",
                "攻击力": "12-13",
                "攻击类型": "普通",
                "攻击间隔": "1.35",
                "攻击范围": "100",
            },
        ]

        clean_rows = analyzer.build_clean_wave_rows(raw_rows)

        self.assertEqual(
            list(clean_rows[0].keys()),
            [
                "波次",
                "怪物名称",
                "等级",
                "生命值",
                "护甲值",
                "护甲类型",
                "移动速度",
                "攻击力",
                "攻击类型",
                "攻击间隔",
                "攻击范围",
                "是否Boss/特殊怪",
                "备注",
            ],
        )
        self.assertEqual([row["怪物名称"] for row in clean_rows], ["强盗", "蜘蛛"])
        self.assertEqual(clean_rows[0]["是否Boss/特殊怪"], "特殊怪")
        self.assertNotIn("单位ID", clean_rows[0])
        self.assertNotIn("脚本行", clean_rows[0])

    def test_xlsx_has_player_and_raw_sheets_with_text_attack_cells(self):
        analyzer = load_analyzer()
        clean_rows = [
            {
                "波次": "1",
                "怪物名称": "强盗",
                "等级": "1",
                "生命值": "7",
                "护甲值": "0",
                "护甲类型": "物理",
                "移动速度": "200",
                "攻击力": "10-11",
                "攻击类型": "普通",
                "攻击间隔": "1.35",
                "攻击范围": "100",
                "是否Boss/特殊怪": "",
                "备注": "",
            }
        ]
        raw_rows = [
            {
                "波次": "1",
                "单位ID": "nban",
                "名称": "强盗",
                "攻击力": "10-11",
                "脚本行": "13703",
            }
        ]

        with TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "out.xlsx"
            analyzer.write_excel_workbook(path, clean_rows, raw_rows)

            with zipfile.ZipFile(path) as zf:
                workbook = xml_root(zf, "xl/workbook.xml")
                sheet_names = [
                    node.attrib["name"]
                    for node in workbook.findall(
                        ".//{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheet"
                    )
                ]
                self.assertEqual(sheet_names, ["干净版数据", "原始数据"])

                clean_sheet = zf.read("xl/worksheets/sheet1.xml").decode("utf-8")
                self.assertIn('<pane ySplit="1"', clean_sheet)
                self.assertIn('<autoFilter ref="A1:M2"', clean_sheet)
                self.assertRegex(clean_sheet, r'<c r="H2"[^>]*t="inlineStr"')
                self.assertIn("10-11", clean_sheet)
                self.assertIn("<cols>", clean_sheet)

                raw_sheet_root = xml_root(zf, "xl/worksheets/sheet2.xml")
                self.assertIn("单位ID", inline_texts(raw_sheet_root))

    def test_write_csv_keeps_existing_file_when_locked(self):
        analyzer = load_analyzer()
        rows = [{"波次": "1", "名称": "强盗"}]

        with TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "locked.csv"
            path.write_text("old-data", encoding="utf-8")

            with patch.object(Path, "open", side_effect=PermissionError("locked")):
                wrote = analyzer.write_csv(path, rows)

            self.assertFalse(wrote)
            self.assertEqual(path.read_text(encoding="utf-8"), "old-data")


if __name__ == "__main__":
    unittest.main()
