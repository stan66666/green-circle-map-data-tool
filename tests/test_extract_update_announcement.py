import hashlib
import importlib.util
import json
import struct
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "extract_update_announcement.py"


def load_module():
    spec = importlib.util.spec_from_file_location(
        "extract_update_announcement", MODULE_PATH
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def c_string(value: str) -> bytes:
    return value.encode("utf-8") + b"\x00"


def build_w3i(loading_text: str, loading_encoding: str = "utf-8") -> bytes:
    header = struct.pack("<iii", 25, 1, 6068)
    header += c_string("绿色循环圈外传V8.7.3")
    header += c_string("作者")
    header += c_string("地图说明")
    header += c_string("1-8")
    header += struct.pack("<8f", *([0.0] * 8))
    header += struct.pack("<4i", 1, 1, 1, 1)
    header += struct.pack("<iiI", 94, 94, 0)
    header += b"V"
    header += struct.pack("<i", -1)
    header += c_string("loadingscreen.mdx")
    header += loading_text.encode(loading_encoding) + b"\x00"
    header += c_string("地图标题")
    header += c_string("地图副标题")
    return header


class ExtractUpdateAnnouncementTests(unittest.TestCase):
    def setUp(self):
        self.module = load_module()

    def test_reads_only_the_loading_screen_announcement_field(self):
        loading_text = (
            "|cffff0303【更新简介】|r\r\n"
            "1.剑圣塔加强\r\n"
            "2.图腾塔传送效果调整\r\n"
            "补充说明延续上一条"
        )
        document = self.module.extract_document(
            build_w3i(loading_text), "a" * 64
        )

        self.assertTrue(document["noticeFound"])
        self.assertEqual(document["sourceField"], "loadingScreenText")
        self.assertEqual(document["title"], "更新简介")
        self.assertEqual(
            document["entries"],
            [
                {"index": 1, "text": "剑圣塔加强"},
                {"index": 2, "text": "图腾塔传送效果调整 补充说明延续上一条"},
            ],
        )
        self.assertNotIn("|cffff0303", document["rawText"])

    def test_does_not_treat_unrelated_loading_text_as_an_announcement(self):
        document = self.module.extract_document(
            build_w3i("欢迎来到绿色循环圈"), "b" * 64
        )

        self.assertFalse(document["noticeFound"])
        self.assertEqual(document["entries"], [])

    def test_reads_legacy_chinese_encoding_inside_the_formal_field(self):
        document = self.module.extract_document(
            build_w3i("【更新公告】\n1.老版本图腾塔加强", "gb18030"),
            "e" * 64,
        )

        self.assertTrue(document["noticeFound"])
        self.assertEqual(
            document["entries"], [{"index": 1, "text": "老版本图腾塔加强"}]
        )

    def test_stops_before_footer_text_after_a_blank_line(self):
        document = self.module.extract_document(
            build_w3i(
                "【更新简介】\n1.月之女神加强\n2.图腾塔加强\n\n"
                "关注公众号查看攻略\n加入玩家群"
            ),
            "f" * 64,
        )

        self.assertEqual(
            document["entries"],
            [
                {"index": 1, "text": "月之女神加强"},
                {"index": 2, "text": "图腾塔加强"},
            ],
        )

    def test_writes_a_traceable_json_document(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            raw_dir = root / "raw"
            raw_dir.mkdir()
            payload = build_w3i("【更新公告】\n1.月之女神加强")
            (raw_dir / "war3map.w3i").write_bytes(payload)
            output = root / "announcements" / "update_announcement.json"

            report = self.module.extract_update_announcement(
                raw_dir, "c" * 64, output
            )
            saved = json.loads(output.read_text(encoding="utf-8"))

            self.assertEqual(report["entryCount"], 1)
            self.assertEqual(saved["mapSha256"], "c" * 64)
            self.assertEqual(saved["sourceFile"], "war3map.w3i")
            self.assertEqual(
                saved["sourceFileSha256"], hashlib.sha256(payload).hexdigest()
            )

    def test_each_new_map_uses_its_own_announcement_content(self):
        first = self.module.extract_document(
            build_w3i("【更新内容】\n1.测试塔甲加强"), "1" * 64
        )
        second = self.module.extract_document(
            build_w3i("【更新内容】\n1.测试塔乙技能调整\n2.第十波生命调整"),
            "2" * 64,
        )

        self.assertEqual(first["entries"], [{"index": 1, "text": "测试塔甲加强"}])
        self.assertEqual(
            second["entries"],
            [
                {"index": 1, "text": "测试塔乙技能调整"},
                {"index": 2, "text": "第十波生命调整"},
            ],
        )
        self.assertNotEqual(first["mapSha256"], second["mapSha256"])

    def test_rejects_a_truncated_map_info_file(self):
        with self.assertRaisesRegex(ValueError, "war3map.w3i"):
            self.module.extract_document(b"\x19\x00", "d" * 64)


if __name__ == "__main__":
    unittest.main()
