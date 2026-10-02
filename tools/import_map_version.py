#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""绿色循环圈地图版本导入工具。

用途：
1. 导入任意一个 .w3x/.w3m 地图；
2. 复用 analyze_w3x.py 的解包和解析逻辑；
3. 生成 data/versions/<版本>/raw、tables、index；
4. 更新根目录聚合检索索引，供 search.html 本地检索。
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import importlib.util
import json
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path
import sys
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from coverage_ledger import observed, diagnostic, LedgerWriteError
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
ANALYZER_PATH = Path(__file__).resolve().parent / "analyze_w3x.py"
TOWER_PROFILE_EXTRACTOR_PATH = Path(__file__).resolve().parent / "extract_tower_profiles.py"


def file_sha256(path: Path) -> str:
    sha = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            sha.update(chunk)
    return sha.hexdigest()


def source_time_info(path: Path | None) -> dict[str, Any]:
    if path is None or not path.exists():
        return {"source_modified_at": "", "source_modified_timestamp": 0.0}
    stamp = path.stat().st_mtime
    return {
        "source_modified_at": datetime.fromtimestamp(stamp).strftime("%Y-%m-%d %H:%M:%S"),
        "source_modified_timestamp": stamp,
    }


def preferred_source_map(metadata: dict[str, Any]) -> Path | None:
    source_file = str(metadata.get("source_file", ""))
    if source_file:
        inbox_path = ROOT / "maps_inbox" / source_file
        if inbox_path.exists():
            return inbox_path
    source_map = str(metadata.get("source_map", ""))
    if source_map:
        source_path = Path(source_map)
        if source_path.exists():
            return source_path
    return None


def load_analyzer():
    spec = importlib.util.spec_from_file_location("analyze_w3x", ANALYZER_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载解析脚本: {ANALYZER_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def load_tower_profile_extractor():
    spec = importlib.util.spec_from_file_location("extract_tower_profiles", TOWER_PROFILE_EXTRACTOR_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载塔档案模块: {TOWER_PROFILE_EXTRACTOR_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def safe_name(value: str, fallback: str = "未命名地图") -> str:
    value = value.strip() or fallback
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", value)
    value = re.sub(r"\s+", "_", value)
    value = re.sub(r"_+", "_", value).strip("._ ")
    return value[:90] or fallback


def strip_war3_color(value: str) -> str:
    value = re.sub(r"\|c[0-9a-fA-F]{8}", "", value)
    value = value.replace("|r", "").replace("|R", "")
    value = value.replace("|n", " ")
    return value.strip().strip('"')


CHANGE_FIELDS = [
    ("attack", "攻击力"),
    ("attack_type", "攻击类型"),
    ("attack_interval", "攻击间隔"),
    ("attack_range", "攻击范围"),
    ("hp", "生命值"),
    ("armor_type", "护甲类型"),
    ("skill_mechanism", "技能/机制"),
]

COMPARABLE_TYPES = {"怪物", "抓取", "宠物捕获", "技能", "英雄塔", "成长塔", "塔技能"}
TECHNICAL_ABILITY_IDS = {
    "Aloc",
    "Avul",
    "AInv",
    "Ault",
    "A03C",
    "A04B",
    "A04C",
    "A04D",
    "A072",
}
VALUE_FIELD_RE = re.compile(r"^(?:Data[A-Z]|UnitID)\d+$")
COOLDOWN_FIELD_RE = re.compile(r"^Cool\d+$")
RANGE_FIELD_RE = re.compile(r"^(?:Rng|Area)\d+$")
TARGET_FIELD_RE = re.compile(r"^targs\d+$")
W3A_COOLDOWN_FIELDS = {"acdn"}
W3A_RANGE_FIELDS = {"aare", "aran"}
W3A_TARGET_FIELDS = {"atar"}


def resolve_trigstr(value: str, wts: dict[str, str]) -> str:
    return strip_war3_color(wts.get(value, value))


def read_map_info(analyzer, archive, map_path: Path) -> dict[str, str]:
    title = map_path.stem
    author = ""
    description = ""
    recommended = ""
    version = ""
    wts: dict[str, str] = {}
    version_parse_status = "missing_w3i"

    wts_data = archive.read_file("war3map.wts")
    if wts_data:
        wts = analyzer.parse_wts(wts_data)

    w3i = archive.read_file("war3map.w3i")
    if w3i and len(w3i) > 8:
        # W3I: format version, save count, editor version; 28+ additionally
        # contains four game-version integers before the four strings.
        format_version = int.from_bytes(w3i[:4], "little")
        offset = 28 if format_version in {28, 31} else 12
        if format_version not in {18, 25, 28, 31} or len(w3i) <= offset:
            diagnostic("w3i_format", "unsupported", reason="unsupported_w3i_format")
            return {"map_title": title, "map_author": "", "map_description": "", "map_recommended": "", "detected_version": "", "version_parse_status": "unsupported_w3i_format"}
        strings: list[str] = []
        for _ in range(4):
            try:
                if offset >= len(w3i) or w3i.find(b"\x00", offset) < 0:
                    raise ValueError("Truncated W3I string table")
                text, offset = analyzer.read_c_string(w3i, offset)
            except Exception as exc:
                diagnostic("w3i_strings", "parse_failed", error=exc)
                strings = []
                version_parse_status = "malformed_w3i_strings"
                break
            strings.append(resolve_trigstr(text, wts))
        if strings:
            version_parse_status = "parsed"
            title = strings[0] or title
        if len(strings) > 1:
            author = strings[1]
        if len(strings) > 2:
            description = strings[2]
        if len(strings) > 3:
            recommended = strings[3]

    search_text = "\n".join([title, description, recommended])
    version_patterns = [
        r"(?:版本|版|ver(?:sion)?|v)\s*[:：]?\s*([0-9]+(?:\.[0-9]+){1,4}[a-zA-Z0-9_-]*)",
        r"([0-9]+(?:\.[0-9]+){2,4}[a-zA-Z0-9_-]*)",
    ]
    for pattern in version_patterns if version_parse_status == "parsed" else []:
        match = re.search(pattern, search_text, re.I)
        if match:
            version = match.group(1)
            break

    return {
        "map_title": title,
        "map_author": author,
        "map_description": description,
        "map_recommended": recommended,
        "detected_version": version,
        "version_parse_status": version_parse_status,
    }


def make_version_dir(data_dir: Path, map_path: Path, map_info: dict[str, str]) -> tuple[str, Path, str]:
    imported_at = datetime.now().strftime("%Y%m%d_%H%M%S")
    if map_info.get("detected_version"):
        base = f"{map_info.get('map_title') or map_path.stem}_{map_info['detected_version']}_{imported_at}"
    else:
        base = f"{map_path.stem}_{imported_at}"
    version = safe_name(base)

    versions_dir = data_dir / "versions"
    versions_dir.mkdir(parents=True, exist_ok=True)
    target = versions_dir / version
    if not target.exists():
        return version, target, imported_at

    # 不覆盖旧版本目录；同名时追加导入时间和序号。
    for index in range(2, 1000):
        candidate = versions_dir / safe_name(f"{version}_{imported_at}_{index:02d}")
        if not candidate.exists():
            return candidate.name, candidate, imported_at
    raise RuntimeError("无法创建唯一版本目录，请检查 data/versions 下的目录数量")


def load_txt_sections(analyzer, raw_dir: Path, patterns: list[str]) -> dict[str, dict[str, str]]:
    paths: list[Path] = []
    for pattern in patterns:
        paths.extend(sorted(raw_dir.glob(pattern)))
    return analyzer.merge_txt_sections(paths)


def normalize_notice_text(value: str) -> str:
    value = strip_war3_color(value)
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]+", "", value)
    value = value.replace("\\n", "\n")
    value = re.sub(r"\r\n?", "\n", value)
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()


def looks_like_update_intro(value: str) -> bool:
    text = normalize_notice_text(value)
    if len(text) < 4:
        return False
    compact = re.sub(r"\s+", "", text)
    return "更新简介" in compact


def decoded_text_candidates(path: Path) -> list[str]:
    if not path.exists() or not path.is_file():
        return []
    if path.stat().st_size > 20 * 1024 * 1024:
        return []
    data = path.read_bytes()
    texts: list[str] = []
    seen: set[str] = set()
    for encoding in ("utf-8", "gb18030", "utf-16le", "utf-16be", "latin1"):
        text = data.decode(encoding, errors="ignore")
        if text and text not in seen:
            seen.add(text)
            texts.append(text)
    return texts


def update_notice_blocks(value: str) -> list[str]:
    text = normalize_notice_text(value)
    blocks: list[str] = []
    for match in re.finditer(r"(?:【)?更新简介(?:】)?", text):
        start = match.start()
        if start > 0 and text[start - 1] == "【":
            start -= 1
        tail = text[start:]
        end_match = re.search(r"\n\s*\n", tail)
        block = tail[: end_match.start()] if end_match else tail[:1200]
        block = normalize_notice_text(block)
        if looks_like_update_intro(block):
            blocks.append(block)
    if not blocks and looks_like_update_intro(text):
        blocks.append(text[:1200])
    return blocks


def add_announcement_row(
    rows: list[dict[str, str]],
    seen: set[str],
    content: str,
    source_file: str,
    location: str,
    confidence: str = "疑似",
) -> None:
    text = normalize_notice_text(content)
    if not looks_like_update_intro(text) or text in seen:
        return
    seen.add(text)
    rows.append(
        {
            "标题": "更新公告",
            "内容": text[:1200],
            "来源文件": source_file,
            "脚本行": location,
            "可信度": confidence,
        }
    )


def parse_wts_blocks(path: Path) -> list[tuple[str, str]]:
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8", errors="ignore")
    pattern = re.compile(r"STRING\s+(\d+)\s*\{\s*(.*?)\s*\}", re.S)
    return [(f"STRING {match.group(1)}", match.group(2)) for match in pattern.finditer(text)]


def iter_jass_strings(text: str) -> list[tuple[int, str]]:
    strings: list[tuple[int, str]] = []
    index = 0
    length = len(text)
    line_no = 1
    while index < length:
        char = text[index]
        if char == "\n":
            line_no += 1
            index += 1
            continue
        if char != '"':
            index += 1
            continue
        start_line = line_no
        index += 1
        chars: list[str] = []
        while index < length:
            char = text[index]
            if char == "\\" and index + 1 < length:
                next_char = text[index + 1]
                chars.append(next_char)
                if next_char == "\n":
                    line_no += 1
                index += 2
                continue
            if char == '"':
                index += 1
                break
            if char == "\n":
                line_no += 1
            chars.append(char)
            index += 1
        strings.append((start_line, "".join(chars)))
    return strings


def detect_map_version_from_raw(raw_dir: Path) -> str:
    version_pattern = re.compile(r"V\d+(?:\.\d+){1,4}", re.I)
    for name in ("war3map.w3i", "war3map.j"):
        path = raw_dir / name
        if not path.exists():
            continue
        text = path.read_bytes().decode("utf-8", errors="ignore")
        match = version_pattern.search(strip_war3_color(text))
        if match:
            return match.group(0).upper()
    return ""


def extract_announcement_rows(raw_dir: Path) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    seen: set[str] = set()

    for text in decoded_text_candidates(raw_dir / "war3map.w3i"):
        for block in update_notice_blocks(text):
            add_announcement_row(rows, seen, block, "war3map.w3i", "全文文字扫描", "载入界面文字，需人工核对")

    for label, raw_text in parse_wts_blocks(raw_dir / "war3map.wts"):
        for block in update_notice_blocks(raw_text):
            add_announcement_row(rows, seen, block, "war3map.wts", label)

    jass_path = raw_dir / "war3map.j"
    if jass_path.exists():
        jass_text = jass_path.read_text(encoding="utf-8", errors="ignore")
        for line_no, raw_text in iter_jass_strings(jass_text):
            for block in update_notice_blocks(raw_text):
                add_announcement_row(rows, seen, block, "war3map.j", str(line_no))

    for path in sorted(raw_dir.rglob("*")):
        if not path.is_file() or path.name in {"war3map.w3i", "war3map.wts", "war3map.j"}:
            continue
        if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".tga", ".blp"}:
            continue
        for text in decoded_text_candidates(path):
            for block in update_notice_blocks(text):
                try:
                    source_file = str(path.relative_to(raw_dir)).replace("\\", "/")
                except ValueError:
                    source_file = path.name
                add_announcement_row(rows, seen, block, source_file, "全文文字扫描")

    return rows


def load_tables(analyzer, raw_dir: Path) -> dict[str, list[dict[str, str]]]:
    required = [
        raw_dir / "Units__UnitUI.slk",
        raw_dir / "Units__UnitBalance.slk",
        raw_dir / "Units__UnitWeapons.slk",
        raw_dir / "war3map.j",
    ]
    missing = [path.name for path in required if not path.exists()]
    if missing:
        raise RuntimeError("缺少核心解析文件: " + "、".join(missing))

    ui_rows = observed("parse_slk:Units__UnitUI.slk", analyzer.parse_slk, raw_dir / "Units__UnitUI.slk", input_path=raw_dir / "Units__UnitUI.slk")
    balance_rows = observed("parse_slk:Units__UnitBalance.slk", analyzer.parse_slk, raw_dir / "Units__UnitBalance.slk", input_path=raw_dir / "Units__UnitBalance.slk")
    weapon_rows = observed("parse_slk:Units__UnitWeapons.slk", analyzer.parse_slk, raw_dir / "Units__UnitWeapons.slk", input_path=raw_dir / "Units__UnitWeapons.slk")
    unit_ability_path = raw_dir / "Units__UnitAbilities.slk"
    unit_ability_rows = analyzer.parse_slk(unit_ability_path) if unit_ability_path.exists() else {}
    unit_txt = load_txt_sections(
        analyzer,
        raw_dir,
        [
            "Units__*UnitStrings.txt",
            "Units__CampaignUnitStrings.txt",
            "Units__CustomUnitStrings.txt",
        ],
    )

    wave_rows = analyzer.extract_wave_rows(raw_dir / "war3map.j", ui_rows, balance_rows, weapon_rows, unit_txt)
    clean_rows = analyzer.build_clean_wave_rows(wave_rows)
    capture_rows = analyzer.build_capture_rows(wave_rows)
    pet_rows = analyzer.build_pet_rows(ui_rows, balance_rows, weapon_rows, unit_txt)
    ability_path = raw_dir / "Units__AbilityData.slk"
    ability_data = analyzer.parse_slk(ability_path) if ability_path.exists() else {}
    ability_rows = build_ability_rows(analyzer, raw_dir)
    hero_tower_rows = build_hero_tower_rows(
        analyzer,
        raw_dir,
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )
    growth_tower_rows = build_growth_tower_rows(
        analyzer,
        raw_dir,
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )
    classified_tower_rows = build_classified_tower_rows(
        analyzer,
        raw_dir,
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )
    tower_rows = hero_tower_rows + growth_tower_rows + classified_tower_rows
    tower_ability_ids = collect_tower_ability_ids(tower_rows, unit_ability_rows)
    ability_mods = parse_w3a_ability_mods(analyzer, raw_dir)
    script_refs = extract_script_formula_refs(analyzer, raw_dir, tower_ability_ids)
    tower_unit_ids = [row_value(row, "单位ID") for row in tower_rows if row_value(row, "单位ID")]
    unit_script_refs = extract_unit_script_refs(analyzer, raw_dir, tower_unit_ids)
    tower_skill_rows = build_tower_skill_rows(
        tower_rows,
        unit_ability_rows,
        ability_rows,
        ability_data,
        ability_mods,
        script_refs,
    )
    tower_skill_rows.extend(build_tower_script_skill_rows(tower_rows, unit_script_refs))
    announcement_rows = extract_announcement_rows(raw_dir)

    return {
        "raw_monsters": wave_rows,
        "clean_monsters": clean_rows,
        "clean_capture": capture_rows,
        "clean_pets": pet_rows,
        "hero_towers": hero_tower_rows,
        "growth_towers": growth_tower_rows,
        "classified_towers": classified_tower_rows,
        "tower_skills": tower_skill_rows,
        "raw_abilities": ability_rows,
        "announcements": announcement_rows,
    }


def load_tower_tables(analyzer, raw_dir: Path) -> dict[str, list[dict[str, str]]]:
    required = [
        raw_dir / "Units__UnitUI.slk",
        raw_dir / "Units__UnitBalance.slk",
        raw_dir / "Units__UnitWeapons.slk",
        raw_dir / "war3map.j",
    ]
    missing = [path.name for path in required if not path.exists()]
    if missing:
        raise RuntimeError("缺少核心塔解析文件: " + "、".join(missing))

    ui_rows = observed("parse_slk:Units__UnitUI.slk", analyzer.parse_slk, raw_dir / "Units__UnitUI.slk", input_path=raw_dir / "Units__UnitUI.slk")
    balance_rows = observed("parse_slk:Units__UnitBalance.slk", analyzer.parse_slk, raw_dir / "Units__UnitBalance.slk", input_path=raw_dir / "Units__UnitBalance.slk")
    weapon_rows = observed("parse_slk:Units__UnitWeapons.slk", analyzer.parse_slk, raw_dir / "Units__UnitWeapons.slk", input_path=raw_dir / "Units__UnitWeapons.slk")
    unit_ability_path = raw_dir / "Units__UnitAbilities.slk"
    unit_ability_rows = analyzer.parse_slk(unit_ability_path) if unit_ability_path.exists() else {}
    unit_txt = load_txt_sections(
        analyzer,
        raw_dir,
        [
            "Units__*UnitStrings.txt",
            "Units__CampaignUnitStrings.txt",
            "Units__CustomUnitStrings.txt",
        ],
    )
    ability_path = raw_dir / "Units__AbilityData.slk"
    ability_data = analyzer.parse_slk(ability_path) if ability_path.exists() else {}
    ability_rows = build_ability_rows(analyzer, raw_dir)
    hero_tower_rows = build_hero_tower_rows(
        analyzer,
        raw_dir,
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )
    growth_tower_rows = build_growth_tower_rows(
        analyzer,
        raw_dir,
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )
    classified_tower_rows = build_classified_tower_rows(
        analyzer,
        raw_dir,
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )
    tower_rows = hero_tower_rows + growth_tower_rows + classified_tower_rows
    tower_ability_ids = collect_tower_ability_ids(tower_rows, unit_ability_rows)
    ability_mods = parse_w3a_ability_mods(analyzer, raw_dir)
    script_refs = extract_script_formula_refs(analyzer, raw_dir, tower_ability_ids)
    tower_unit_ids = [row_value(row, "单位ID") for row in tower_rows if row_value(row, "单位ID")]
    unit_script_refs = extract_unit_script_refs(analyzer, raw_dir, tower_unit_ids)
    tower_skill_rows = build_tower_skill_rows(
        tower_rows,
        unit_ability_rows,
        ability_rows,
        ability_data,
        ability_mods,
        script_refs,
    )
    tower_skill_rows.extend(build_tower_script_skill_rows(tower_rows, unit_script_refs))
    return {
        "hero_towers": hero_tower_rows,
        "growth_towers": growth_tower_rows,
        "classified_towers": classified_tower_rows,
        "tower_skills": tower_skill_rows,
        "raw_abilities": ability_rows,
    }


def ability_name(analyzer, ability_id: str, row: dict[str, str], txt: dict[str, dict[str, str]]) -> str:
    text_fields = txt.get(ability_id, {})
    for key in ("Name", "EditorName", "Tip", "Untip"):
        value = text_fields.get(key) or row.get(key) or row.get(key.lower(), "")
        if value:
            return analyzer.strip_war3_color(str(value))
    for key in ("comments", "Comment", "code"):
        if row.get(key):
            return str(row[key])
    return ability_id


def build_ability_rows(analyzer, raw_dir: Path) -> list[dict[str, str]]:
    ability_path = raw_dir / "Units__AbilityData.slk"
    if not ability_path.exists():
        return []
    ability_data = analyzer.parse_slk(ability_path)
    ability_txt = load_txt_sections(analyzer, raw_dir, ["Units__*AbilityStrings.txt", "Units__*AbilityFunc.txt"])
    rows: list[dict[str, str]] = []
    for ability_id, fields in sorted(ability_data.items()):
        text_fields = ability_txt.get(ability_id, {})
        tip = analyzer.strip_war3_color(text_fields.get("Tip", ""))
        ubertip = analyzer.strip_war3_color(text_fields.get("Ubertip", ""))
        rows.append(
            {
                "技能ID": ability_id,
                "技能名": ability_name(analyzer, ability_id, fields, ability_txt),
                "提示": tip,
                "说明": ubertip,
                "来源文件": "Units/AbilityData.slk",
                "原始字段": json.dumps(fields, ensure_ascii=False, sort_keys=True),
            }
        )
    return rows


def write_csv(path: Path, rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    columns: list[str] = []
    for row in rows:
        for key in row:
            if key not in columns:
                columns.append(key)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def write_tables(analyzer, tables_dir: Path, tables: dict[str, list[dict[str, str]]]) -> None:
    tables_dir.mkdir(parents=True, exist_ok=True)
    mvp_tables = build_mvp_tables(tables)
    write_csv(tables_dir / "monster_clean.csv", mvp_tables["monster_clean"])
    write_csv(tables_dir / "tower_clean.csv", mvp_tables["tower_clean"])
    write_csv(tables_dir / "skill_clean.csv", mvp_tables["skill_clean"])
    write_csv(tables_dir / "update_notice.csv", mvp_tables["update_notice"])
    write_csv(tables_dir / "script_evidence.csv", mvp_tables["script_evidence"])

    # 旧文件继续保留，方便人工回溯；普通搜索索引不再直接读取这些调试表。
    write_csv(tables_dir / "raw_monsters.csv", tables["raw_monsters"])
    write_csv(tables_dir / "clean_monsters.csv", tables["clean_monsters"])
    write_csv(tables_dir / "clean_capture.csv", tables["clean_capture"])
    write_csv(tables_dir / "clean_pets.csv", tables["clean_pets"])
    write_csv(tables_dir / "hero_towers.csv", tables.get("hero_towers", []))
    write_csv(tables_dir / "growth_towers.csv", tables.get("growth_towers", []))
    write_csv(tables_dir / "classified_towers.csv", tables.get("classified_towers", []))
    write_csv(tables_dir / "tower_skills.csv", tables.get("tower_skills", []))
    write_csv(tables_dir / "raw_abilities.csv", tables["raw_abilities"])
    write_csv(tables_dir / "announcements.csv", tables.get("announcements", []))
    analyzer.write_excel_workbook(
        tables_dir / "clean_monsters.xlsx",
        tables["clean_monsters"],
        tables["raw_monsters"],
    )


def write_tower_profiles_for_version(
    analyzer,
    version_dir: Path,
    tables: dict[str, list[dict[str, str]]],
) -> dict[str, int]:
    extractor = load_tower_profile_extractor()
    return extractor.generate_tower_profiles(
        analyzer=analyzer,
        raw_dir=version_dir / "raw",
        tables=tables,
        version=version_dir.name,
        profiles_dir=version_dir / "tower_profiles",
        tables_dir=version_dir / "tables",
    )


def compact_record(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def row_value(row: dict[str, str], *keys: str) -> str:
    for key in keys:
        value = compact_record(row.get(key))
        if value:
            return value
    return ""


def monster_detail_rows(raw_rows: list[dict[str, str]]) -> dict[tuple[str, str], dict[str, str]]:
    details: dict[tuple[str, str], dict[str, str]] = {}
    for row in raw_rows:
        for wave_key in (row_value(row, "波次"), row_value(row, "波次标签")):
            key = (wave_key, row_value(row, "名称"))
            if key[0] or key[1]:
                details.setdefault(key, row)
    return details


def contains_jass_code(value: Any) -> bool:
    text = compact_record(value)
    if not text:
        return False
    return any(
        marker in text
        for marker in (
            "call ",
            "function ",
            "endfunction",
            "GetTrigger",
            "GetSpellAbilityId",
            "UnitDamage",
            "SetPlayerTech",
            "SetUnitAbility",
        )
    )


def clean_value(value: Any) -> str:
    text = compact_record(value)
    return "" if contains_jass_code(text) else text


def build_tower_clean_rows(tables: dict[str, list[dict[str, str]]]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for table_key, tower_type in (
        ("hero_towers", "英雄塔"),
        ("growth_towers", "成长塔"),
        ("classified_towers", "分类塔"),
    ):
        for row in tables.get(table_key, []):
            rows.append(
                {
                    "塔类型": row_value(row, "分类") or tower_type,
                    "塔名称": row_value(row, "名称"),
                    "单位ID": row_value(row, "单位ID"),
                    "生命值": row_value(row, "生命值"),
                    "护甲类型": row_value(row, "护甲类型"),
                    "攻击力": row_value(row, "攻击力"),
                    "攻击类型": row_value(row, "攻击类型"),
                    "攻击间隔": row_value(row, "攻击间隔"),
                    "攻击范围": row_value(row, "攻击范围"),
                    "技能列表": row_value(row, "技能/机制"),
                    "备注": row_value(row, "备注"),
                }
            )
    return rows


def build_skill_clean_rows(tables: dict[str, list[dict[str, str]]]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for row in tables.get("tower_skills", []):
        ability_id = row_value(row, "技能ID")
        if ability_id == "脚本":
            continue
        value_summary = clean_value(row.get("伤害/数值"))
        item = {
            "数据归属": row_value(row, "塔类型"),
            "所属单位": row_value(row, "塔名"),
            "单位ID": row_value(row, "单位ID"),
            "技能ID": ability_id,
            "技能名": row_value(row, "技能名/模板"),
            "技能说明": row_value(row, "技能说明"),
            "伤害/数值": value_summary,
            "冷却": clean_value(row.get("冷却")),
            "范围": clean_value(row.get("范围")),
            "目标": clean_value(row.get("目标")),
            "备注": "脚本证据见高级模式" if row_value(row, "脚本公式") else row_value(row, "备注"),
        }
        key = (item["数据归属"], item["单位ID"], item["技能ID"])
        if key not in seen:
            seen.add(key)
            rows.append(item)

    for row in tables.get("raw_abilities", []):
        ability_id = row_value(row, "技能ID")
        if not ability_id:
            continue
        key = ("技能表", "", ability_id)
        if key in seen:
            continue
        seen.add(key)
        rows.append(
            {
                "数据归属": "技能表",
                "所属单位": "",
                "单位ID": "",
                "技能ID": ability_id,
                "技能名": row_value(row, "技能名"),
                "技能说明": "；".join(part for part in [row_value(row, "提示"), row_value(row, "说明")] if part),
                "伤害/数值": "",
                "冷却": "",
                "范围": "",
                "目标": "",
                "备注": "技能基础数据来自 AbilityData.slk",
            }
        )
    return rows


def build_update_notice_rows(tables: dict[str, list[dict[str, str]]]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for row in tables.get("announcements", []):
        rows.append(
            {
                "标题": row_value(row, "标题") or "更新公告",
                "内容": row_value(row, "内容"),
                "来源文件": row_value(row, "来源文件"),
                "可信度": row_value(row, "可信度") or "疑似",
            }
        )
    return rows


def split_formula_evidence(value: str) -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    for part in re.split(r"；+", compact_record(value)):
        if not part:
            continue
        match = re.match(r"(\d+):\s*(.*)", part)
        if match:
            rows.append((match.group(1), match.group(2)))
        else:
            rows.append(("", part))
    return rows


def build_script_evidence_rows(tables: dict[str, list[dict[str, str]]]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for row in tables.get("raw_monsters", []):
        if row_value(row, "脚本行"):
            rows.append(
                {
                    "数据类型": "怪物",
                    "关联对象": row_value(row, "名称"),
                    "关联ID": row_value(row, "单位ID"),
                    "来源文件": "war3map.j",
                    "脚本行": row_value(row, "脚本行"),
                    "JASS代码片段": "",
                    "推断说明": "怪物波次来自脚本刷怪位置",
                    "可信度": "中",
                }
            )

    for table_key, data_type in (
        ("hero_towers", "英雄塔"),
        ("growth_towers", "成长塔"),
        ("classified_towers", "分类塔"),
    ):
        for row in tables.get(table_key, []):
            if row_value(row, "脚本行"):
                rows.append(
                    {
                        "数据类型": data_type,
                        "关联对象": row_value(row, "名称"),
                        "关联ID": row_value(row, "单位ID"),
                        "来源文件": "war3map.j",
                        "脚本行": row_value(row, "脚本行"),
                        "JASS代码片段": "",
                        "推断说明": row_value(row, "备注"),
                        "可信度": "疑似",
                    }
                )

    for row in tables.get("tower_skills", []):
        formula = row_value(row, "脚本公式")
        if not formula:
            continue
        for line_no, snippet in split_formula_evidence(formula):
            rows.append(
                {
                    "数据类型": "技能",
                    "关联对象": row_value(row, "塔名") + " - " + row_value(row, "技能名/模板"),
                    "关联ID": "；".join(part for part in [row_value(row, "单位ID"), row_value(row, "技能ID")] if part),
                    "来源文件": "war3map.j",
                    "脚本行": line_no,
                    "JASS代码片段": snippet,
                    "推断说明": row_value(row, "备注") or "技能脚本公式证据",
                    "可信度": row_value(row, "可信度") or "疑似",
                }
            )

    for row in tables.get("announcements", []):
        rows.append(
            {
                "数据类型": "更新公告",
                "关联对象": row_value(row, "标题") or "更新公告",
                "关联ID": "",
                "来源文件": row_value(row, "来源文件"),
                "脚本行": row_value(row, "脚本行"),
                "JASS代码片段": "",
                "推断说明": "更新公告来源位置",
                "可信度": row_value(row, "可信度") or "疑似",
            }
        )
    return rows


def build_mvp_tables(tables: dict[str, list[dict[str, str]]]) -> dict[str, list[dict[str, str]]]:
    return {
        "monster_clean": list(tables.get("monster_clean") or tables.get("clean_monsters", [])),
        "tower_clean": list(tables.get("tower_clean") or build_tower_clean_rows(tables)),
        "skill_clean": list(tables.get("skill_clean") or build_skill_clean_rows(tables)),
        "update_notice": list(tables.get("update_notice") or build_update_notice_rows(tables)),
        "script_evidence": list(tables.get("script_evidence") or build_script_evidence_rows(tables)),
    }


def mvp_table_counts(tables: dict[str, list[dict[str, str]]]) -> dict[str, int]:
    return {name: len(rows) for name, rows in build_mvp_tables(tables).items()}


def rawcode_to_int_literal(rawcode: str) -> str:
    """把 I030/h08O 这类四字符 ID 转成 JASS 里的 $49303330 写法。"""
    try:
        return "$" + rawcode.encode("latin1").hex().upper()
    except UnicodeEncodeError:
        return ""


def iter_function_blocks(analyzer, script_text: str) -> list[tuple[int, int, list[str]]]:
    finder = getattr(analyzer, "find_function_blocks", None)
    if callable(finder):
        return finder(script_text)

    lines = script_text.splitlines()
    blocks: list[tuple[int, int, list[str]]] = []
    start = 0
    while start < len(lines):
        if not lines[start].startswith("function "):
            start += 1
            continue
        end = start + 1
        while end < len(lines) and lines[end] != "endfunction":
            end += 1
        if end < len(lines):
            blocks.append((start + 1, end + 1, lines[start : end + 1]))
        start = end + 1
    return blocks


def split_id_list(value: str) -> list[str]:
    result: list[str] = []
    for item in re.split(r"[,;\s]+", value or ""):
        item = item.strip()
        if not item or item == "_" or item in result:
            continue
        result.append(item)
    return result


def ability_lookup_from_rows(rows: list[dict[str, str]]) -> dict[str, str]:
    lookup: dict[str, str] = {}
    for row in rows:
        ability_id = row_value(row, "技能ID")
        if not ability_id:
            continue
        lookup[ability_id] = row_value(row, "技能名") or ability_id
    return lookup


def number_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return f"{value:.6f}".rstrip("0").rstrip(".")
    text = str(value).strip()
    if not text:
        return ""
    try:
        number = float(text)
    except ValueError:
        return text
    if number.is_integer():
        return str(int(number))
    return f"{number:.6f}".rstrip("0").rstrip(".")


def valid_rawcode(value: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9]{4}", value or ""))


def parse_w3a_ability_mods(analyzer, raw_dir: Path) -> dict[str, dict[str, list[dict[str, str]]]]:
    path = raw_dir / "war3map.w3a"
    if not path.exists():
        diagnostic("parse_w3a", "not_attempted", path, reason="input_missing")
        return {}
    try:
        _version, original, custom = observed("parse_w3a", analyzer.parse_w3u, path.read_bytes(), input_path=path)
    except LedgerWriteError:
        raise
    except Exception as exc:
        diagnostic("parse_w3a", "parse_failed", path, error=exc)
        return {}

    result: dict[str, dict[str, list[dict[str, str]]]] = {}
    for obj in list(original) + list(custom):
        new_id = getattr(obj, "new_id", "")
        base_id = getattr(obj, "base_id", "")
        ability_id = new_id if valid_rawcode(new_id) else base_id
        if not valid_rawcode(ability_id):
            continue
        fields = result.setdefault(ability_id, {})
        for mod in getattr(obj, "modifications", []):
            field = str(getattr(mod, "field", ""))
            if not field:
                continue
            fields.setdefault(field, []).append(
                {
                    "level": number_text(getattr(mod, "level", "")),
                    "value": number_text(getattr(mod, "value", "")),
                }
            )
    return result


def summarize_level_fields(fields: dict[str, str], matcher: re.Pattern[str]) -> str:
    parts: list[str] = []
    for key in sorted(fields, key=lambda item: (re.sub(r"\d+$", "", item), int(re.search(r"\d+$", item).group(0)) if re.search(r"\d+$", item) else 0)):
        if not matcher.match(key):
            continue
        value = number_text(fields.get(key))
        if value:
            parts.append(f"{key}={value}")
    return "；".join(parts)


def summarize_w3a_mods(
    mods: dict[str, list[dict[str, str]]],
    include_fields: set[str] | None = None,
    exclude_fields: set[str] | None = None,
) -> str:
    parts: list[str] = []
    for field in sorted(mods):
        if include_fields is not None and field not in include_fields:
            continue
        if exclude_fields is not None and field in exclude_fields:
            continue
        values = mods.get(field, [])
        for item in values:
            level = compact_record(item.get("level"))
            value = compact_record(item.get("value"))
            if not value:
                continue
            if level:
                parts.append(f"{field}[{level}]={value}")
            else:
                parts.append(f"{field}={value}")
    return "；".join(parts)


def ability_value_summary(fields: dict[str, str], mods: dict[str, list[dict[str, str]]]) -> str:
    slk_values = summarize_level_fields(fields, VALUE_FIELD_RE)
    mod_values = summarize_w3a_mods(
        mods,
        exclude_fields=W3A_COOLDOWN_FIELDS | W3A_RANGE_FIELDS | W3A_TARGET_FIELDS,
    )
    return "；".join(part for part in [slk_values, mod_values] if part)


def ability_cooldown_summary(fields: dict[str, str], mods: dict[str, list[dict[str, str]]]) -> str:
    slk_values: list[str] = []
    for key in sorted(fields):
        if not COOLDOWN_FIELD_RE.match(key):
            continue
        match = re.search(r"\d+$", key)
        level = match.group(0) if match else key
        value = number_text(fields.get(key))
        if value:
            slk_values.append(f"{level}:{value}")
    mod_values = summarize_w3a_mods(mods, include_fields=W3A_COOLDOWN_FIELDS)
    return "；".join(part for part in ["；".join(slk_values), mod_values] if part)


def ability_range_summary(fields: dict[str, str], mods: dict[str, list[dict[str, str]]]) -> str:
    slk_values = summarize_level_fields(fields, RANGE_FIELD_RE)
    mod_values = summarize_w3a_mods(mods, include_fields=W3A_RANGE_FIELDS)
    return "；".join(part for part in [slk_values, mod_values] if part)


def ability_target_summary(fields: dict[str, str], mods: dict[str, list[dict[str, str]]]) -> str:
    slk_values = summarize_level_fields(fields, TARGET_FIELD_RE)
    mod_values = summarize_w3a_mods(mods, include_fields=W3A_TARGET_FIELDS)
    return "；".join(part for part in [slk_values, mod_values] if part)


def ability_label(ability_id: str, ability_rows: dict[str, dict[str, str]], ability_data: dict[str, str]) -> str:
    row = ability_rows.get(ability_id, {})
    name = row_value(row, "技能名") or ability_id
    template = row_value(ability_data, "code")
    if template and template != name:
        return f"{name} / {template}"
    return name


def ability_description(ability_id: str, ability_rows: dict[str, dict[str, str]]) -> str:
    row = ability_rows.get(ability_id, {})
    return "；".join(
        part
        for part in [
            row_value(row, "提示"),
            row_value(row, "说明"),
        ]
        if part
    )


def collect_tower_ability_ids(
    tower_rows: list[dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
) -> list[str]:
    ability_ids: list[str] = []
    for row in tower_rows:
        unit_id = row_value(row, "单位ID")
        fields = unit_ability_rows.get(unit_id, {})
        for ability_id in split_id_list(fields.get("abilList", "")) + split_id_list(fields.get("heroAbilList", "")):
            if ability_id in TECHNICAL_ABILITY_IDS or ability_id in ability_ids:
                continue
            ability_ids.append(ability_id)
    return ability_ids


def extract_script_formula_refs(analyzer, raw_dir: Path, ability_ids: list[str]) -> dict[str, list[dict[str, str]]]:
    script_path = raw_dir / "war3map.j"
    if not script_path.exists() or not ability_ids:
        return {}
    lines = script_path.read_text(encoding="utf-8", errors="replace").splitlines()
    literal_by_id = {ability_id: rawcode_to_int_literal(ability_id) for ability_id in ability_ids}
    result: dict[str, list[dict[str, str]]] = {ability_id: [] for ability_id in ability_ids}
    formula_keywords = (
        "UnitDamage",
        "Damage",
        "伤害",
        "攻击力",
        "力量",
        "敏捷",
        "智力",
    )

    for index, line in enumerate(lines):
        for ability_id, literal in literal_by_id.items():
            if not literal or (literal not in line and ability_id not in line):
                continue
            start = max(0, index - 2)
            end = min(len(lines), index + 3)
            for near_index in range(start, end):
                snippet = lines[near_index].strip()
                if not snippet or not any(keyword in snippet for keyword in formula_keywords):
                    continue
                refs = result.setdefault(ability_id, [])
                item = {
                    "line": str(near_index + 1),
                    "text": strip_war3_color(snippet)[:260],
                }
                if item not in refs:
                    refs.append(item)
            if len(result.get(ability_id, [])) > 8:
                result[ability_id] = result[ability_id][:8]
    return {ability_id: refs for ability_id, refs in result.items() if refs}


def extract_unit_script_refs(analyzer, raw_dir: Path, unit_ids: list[str]) -> dict[str, list[dict[str, str]]]:
    script_path = raw_dir / "war3map.j"
    if not script_path.exists() or not unit_ids:
        return {}
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    literal_by_id = {unit_id: rawcode_to_int_literal(unit_id) for unit_id in unit_ids}
    formula_keywords = (
        "UnitDamage",
        "Damage",
        "GetHeroStat",
        "SetHero",
        "伤害",
        "攻击力",
        "力量",
        "敏捷",
        "智力",
    )
    result: dict[str, list[dict[str, str]]] = {unit_id: [] for unit_id in unit_ids}

    for start_line, _end_line, block in iter_function_blocks(analyzer, script_text):
        joined = "\n".join(block)
        if not any(keyword in joined for keyword in formula_keywords):
            continue
        for unit_id, literal in literal_by_id.items():
            if not literal or (literal not in joined and unit_id not in joined):
                continue
            refs = result.setdefault(unit_id, [])
            for offset, line in enumerate(block):
                snippet = line.strip()
                if not snippet:
                    continue
                if literal not in snippet and unit_id not in snippet and not any(keyword in snippet for keyword in formula_keywords):
                    continue
                item = {
                    "line": str(start_line + offset),
                    "text": strip_war3_color(snippet)[:260],
                }
                if item not in refs:
                    refs.append(item)
                if len(refs) >= 10:
                    break
    return {unit_id: refs for unit_id, refs in result.items() if refs}


def format_script_refs(refs: list[dict[str, str]]) -> str:
    return "；".join(
        f"{compact_record(ref.get('line'))}: {compact_record(ref.get('text'))}"
        for ref in refs
        if compact_record(ref.get("text"))
    )


def build_tower_skill_rows(
    tower_rows: list[dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
    ability_rows: list[dict[str, str]],
    ability_data: dict[str, dict[str, str]],
    ability_mods: dict[str, dict[str, list[dict[str, str]]]],
    script_refs: dict[str, list[dict[str, str]]],
) -> list[dict[str, str]]:
    ability_row_by_id = {row_value(row, "技能ID"): row for row in ability_rows if row_value(row, "技能ID")}
    rows: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for tower in tower_rows:
        unit_id = row_value(tower, "单位ID")
        tower_name = row_value(tower, "名称", "塔名")
        tower_type = row_value(tower, "分类", "塔类型") or "塔"
        fields = unit_ability_rows.get(unit_id, {})
        ability_ids = split_id_list(fields.get("abilList", "")) + split_id_list(fields.get("heroAbilList", ""))
        for ability_id in ability_ids:
            if ability_id in TECHNICAL_ABILITY_IDS:
                continue
            key = (unit_id, ability_id)
            if key in seen:
                continue
            seen.add(key)
            data_fields = ability_data.get(ability_id, {})
            mods = ability_mods.get(ability_id, {})
            value_summary = ability_value_summary(data_fields, mods)
            cooldown = ability_cooldown_summary(data_fields, mods)
            range_summary = ability_range_summary(data_fields, mods)
            target_summary = ability_target_summary(data_fields, mods)
            formula = format_script_refs(script_refs.get(ability_id, []))
            source_parts = ["Units/UnitAbilities.slk"]
            if data_fields:
                source_parts.append("Units/AbilityData.slk")
            if mods:
                source_parts.append("war3map.w3a")
            if formula:
                source_parts.append("war3map.j")
            confidence = "高" if data_fields or mods else "低"
            if formula:
                confidence = "中：含脚本公式，需人工核对触发条件"

            rows.append(
                {
                    "塔类型": tower_type,
                    "单位ID": unit_id,
                    "塔名": tower_name,
                    "技能ID": ability_id,
                    "技能名/模板": ability_label(ability_id, ability_row_by_id, data_fields),
                    "技能说明": ability_description(ability_id, ability_row_by_id),
                    "伤害/数值": value_summary or "未在 AbilityData/w3a 读到直接数值",
                    "冷却": cooldown,
                    "范围": range_summary,
                    "目标": target_summary,
                    "脚本公式": formula,
                    "塔生命值": row_value(tower, "生命值"),
                    "塔攻击力": row_value(tower, "攻击力"),
                    "塔攻击类型": row_value(tower, "攻击类型"),
                    "塔攻击间隔": row_value(tower, "攻击间隔"),
                    "来源": "; ".join(source_parts),
                    "可信度": confidence,
                    "备注": "按塔挂载技能展开；脚本公式只收集命中该技能ID附近的可疑行",
                }
            )
    return rows


def build_tower_script_skill_rows(
    tower_rows: list[dict[str, str]],
    unit_script_refs: dict[str, list[dict[str, str]]],
) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for tower in tower_rows:
        unit_id = row_value(tower, "单位ID")
        refs = unit_script_refs.get(unit_id, [])
        if not refs:
            continue
        formula = format_script_refs(refs)
        tower_type = row_value(tower, "分类", "塔类型") or "塔"
        tower_name = row_value(tower, "名称", "塔名")
        rows.append(
            {
                "塔类型": tower_type,
                "单位ID": unit_id,
                "塔名": tower_name,
                "技能ID": "脚本",
                "技能名/模板": "脚本技能/伤害公式",
                "技能说明": "脚本中按单位ID命中的伤害、攻击力或成长公式",
                "伤害/数值": formula,
                "冷却": "",
                "范围": "",
                "目标": "",
                "脚本公式": formula,
                "塔生命值": row_value(tower, "生命值"),
                "塔攻击力": row_value(tower, "攻击力"),
                "塔攻击类型": row_value(tower, "攻击类型"),
                "塔攻击间隔": row_value(tower, "攻击间隔"),
                "来源": "war3map.j",
                "可信度": "中：脚本命中单位ID和伤害/成长关键词，需人工核对触发条件",
                "备注": "脚本公式按函数块抽取，可能包含同函数内的辅助条件",
            }
        )
    return rows


def unit_ability_summary(
    unit_id: str,
    unit_ability_rows: dict[str, dict[str, str]],
    ability_lookup: dict[str, str],
) -> str:
    fields = unit_ability_rows.get(unit_id, {})
    ability_ids = split_id_list(fields.get("abilList", "")) + split_id_list(fields.get("heroAbilList", ""))
    visible_ids = [ability_id for ability_id in ability_ids if ability_id not in TECHNICAL_ABILITY_IDS]
    parts: list[str] = []
    for ability_id in visible_ids:
        name = ability_lookup.get(ability_id, ability_id)
        if name and name != ability_id:
            parts.append(f"{ability_id}:{name}")
        else:
            parts.append(ability_id)
    return "，".join(parts)


def extract_item_unlock_refs(
    analyzer,
    script_path: Path,
    item_id: str,
    source_label: str,
) -> list[dict[str, str]]:
    if not script_path.exists():
        return []
    item_literal = rawcode_to_int_literal(item_id)
    if not item_literal:
        return []
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    blocks = iter_function_blocks(analyzer, script_text)
    block_by_name: dict[str, tuple[int, int, list[str]]] = {}
    condition_names: set[str] = set()
    for block in blocks:
        start_line, _end_line, lines = block
        if not lines:
            continue
        name_match = re.match(r"function\s+(\w+)\s+", lines[0])
        if not name_match:
            continue
        function_name = name_match.group(1)
        block_by_name[function_name] = block
        joined = "\n".join(lines)
        if item_literal in joined and "GetItemTypeId(GetManipulatedItem())" in joined:
            condition_names.add(function_name)

    action_names: set[str] = set()
    for _start_line, _end_line, lines in blocks:
        joined = "\n".join(lines)
        for cond_match in re.finditer(
            r"TriggerAddCondition\((\w+),\s*Condition\(function\s+(\w+)\)\)",
            joined,
        ):
            trigger_name, condition_name = cond_match.groups()
            if condition_name not in condition_names:
                continue
            action_pattern = rf"TriggerAddAction\({re.escape(trigger_name)},\s*function\s+(\w+)\)"
            action_names.update(re.findall(action_pattern, joined))

    target_blocks = [block_by_name[name] for name in sorted(action_names) if name in block_by_name]
    if not target_blocks:
        target_blocks = [block for block in blocks if block[0] and "\n".join(block[2]).find(item_literal) >= 0]

    refs: list[dict[str, str]] = []
    seen: set[str] = set()
    for start_line, _end_line, block in target_blocks:
        for offset, line in enumerate(block):
            match = re.search(
                r"SetPlayerTechMaxAllowedSwap\((\$[0-9A-Fa-f]{8}),\s*(-?\d+)\s*,\s*GetTriggerPlayer\(\)\)",
                line,
            )
            if not match or match.group(2) != "-1":
                continue
            unit_id = analyzer.rawcode_from_int_literal(match.group(1))
            if not re.fullmatch(r"[A-Za-z0-9]{4}", unit_id) or unit_id in seen:
                continue
            seen.add(unit_id)
            refs.append(
                {
                    "unit_id": unit_id,
                    "script_line": str(start_line + offset),
                    "source": source_label,
                    "item_id": item_id,
                }
            )
    return refs


CONFIRMED_DIRECT_HERO_TOWERS = (
    {
        "unit_id": "h05X",
        "combat_unit_id": "H05W",
        "unit_name": "炼金",
        "tower_tip": "炼金塔",
    },
)


def extract_confirmed_direct_hero_refs(
    analyzer,
    script_path: Path,
    unit_txt: dict[str, dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
) -> list[dict[str, str]]:
    """识别不在英雄卷轴池中、但已逐项确认过建造链路的英雄塔。"""

    if not script_path.exists():
        return []
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    blocks = iter_function_blocks(analyzer, script_text)
    refs: list[dict[str, str]] = []
    for confirmed in CONFIRMED_DIRECT_HERO_TOWERS:
        unit_id = confirmed["unit_id"]
        combat_unit_id = confirmed["combat_unit_id"]
        text_fields = unit_txt.get(unit_id, {})
        unit_name = analyzer.strip_war3_color(str(text_fields.get("Name", "")))
        tower_tip = analyzer.strip_war3_color(str(text_fields.get("Tip", "")))
        combat_fields = unit_ability_rows.get(combat_unit_id, {})
        combat_abilities = compact_record(
            f"{combat_fields.get('abilList', '')},{combat_fields.get('heroAbilList', '')}"
        )
        if (
            confirmed["unit_name"] not in unit_name
            or confirmed["tower_tip"] not in tower_tip
            or not combat_abilities
        ):
            continue

        unit_literal = rawcode_to_int_literal(unit_id)
        combat_literal = rawcode_to_int_literal(combat_unit_id)
        unit_create = re.compile(
            rf"CreateNUnitsAtLoc(?:FacingLocBJ)?\(\s*1\s*,\s*{re.escape(unit_literal)}"
        )
        combat_create = re.compile(
            rf"CreateNUnitsAtLoc(?:FacingLocBJ)?\(\s*1\s*,\s*{re.escape(combat_literal)}"
        )
        for start_line, _end_line, lines in blocks:
            joined = "\n".join(lines)
            if not unit_create.search(joined) or not combat_create.search(joined):
                continue
            script_line = ""
            for offset, line in enumerate(lines):
                if unit_create.search(line):
                    script_line = str(start_line + offset)
                    break
            refs.append(
                {
                    "unit_id": unit_id,
                    "combat_unit_id": combat_unit_id,
                    "script_line": script_line,
                    "source": "独立英雄塔本体与战斗英雄同建造动作",
                    "item_id": "",
                    "recognition_kind": "confirmed_direct_build",
                }
            )
            break
    return refs


def extract_growth_tower_refs(analyzer, script_path: Path) -> list[dict[str, str]]:
    if not script_path.exists():
        return []
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    stored_binding_vars = set(
        re.findall(
            r'call\s+[A-Za-z][A-Za-z0-9_]*\([^\n]*?,\s*"bd2?"\s*,\s*([A-Za-z][A-Za-z0-9_]*)\[',
            script_text,
        )
    )
    stored_binding_vars.update(
        re.findall(
            r'set\s+([A-Za-z][A-Za-z0-9_]*)\[[^\n]*?\]\s*=\s*[A-Za-z][A-Za-z0-9_]*\([^\n]*?,\s*"bd2?"\s*\)',
            script_text,
        )
    )
    by_unit: dict[str, dict[str, str]] = {}
    recognized_pool_vars: set[str] = set()
    for start_line, _end_line, block in iter_function_blocks(analyzer, script_text):
        joined = "\n".join(block)
        random_pool_limits = {
            match.group(1): int(match.group(2))
            for match in re.finditer(
                r'set\s+([A-Za-z][A-Za-z0-9_]*)\['
                r'GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]\s*=\s*'
                r'GetRandomInt\(\s*1\s*,\s*(\d+)\s*\)',
                joined,
            )
            if int(match.group(2)) > 0
        }
        random_pool_vars = set(random_pool_limits)
        has_growth_binding_message = "未绑定成长塔" in joined
        candidate_vars = {
            variable
            for variable in stored_binding_vars
            if f"{variable}[GetConvertedPlayerId(GetTriggerPlayer())]" in joined
        }
        if has_growth_binding_message:
            candidate_vars.update(
                variable
                for variable in random_pool_vars
                if f"{variable}[GetConvertedPlayerId(GetTriggerPlayer())]" in joined
            )
            # 地图重新编译后，持久化值可能先经过中间数组再复制到实际
            # 分支变量。此时变量名不再直接出现在 bd/bd2 的存取调用中，
            # 但“未绑定成长塔”分支及其编号到塔 rawcode 的映射仍是明确证据。
            candidate_vars.update(
                re.findall(
                    r"([A-Za-z][A-Za-z0-9_]*)\["
                    r"GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]"
                    r"\s*==\s*\d+",
                    joined,
                )
            )
        if not candidate_vars:
            continue

        binding_source = ""
        pending_binding: dict[str, str] = {}
        block_refs: dict[str, list[dict[str, str]]] = {
            variable: [] for variable in candidate_vars
        }
        for offset, line in enumerate(block):
            source_match = re.search(
                r'[A-Za-z][A-Za-z0-9_]*\(GetTriggerPlayer\(\),\s*"(bd2?)"',
                line,
            )
            if source_match:
                binding_source = source_match.group(1)

            for variable in candidate_vars:
                binding_match = re.search(
                    rf"{re.escape(variable)}\[GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]"
                    r"\s*==\s*(\d+)",
                    line,
                )
                if binding_match:
                    pending_binding[variable] = binding_match.group(1)

            unlock_match = re.search(
                r"SetPlayerTechMaxAllowedSwap\((\$[0-9A-Fa-f]{8}),\s*-1\s*,\s*GetTriggerPlayer\(\)\)",
                line,
            )
            active_vars = [
                variable for variable in candidate_vars if pending_binding.get(variable)
            ]
            if not unlock_match or len(active_vars) != 1:
                continue

            variable = active_vars[0]
            binding_no = pending_binding[variable]
            unit_id = analyzer.rawcode_from_int_literal(unlock_match.group(1))
            if not re.fullmatch(r"[A-Za-z0-9]{4}", unit_id):
                pending_binding[variable] = ""
                continue
            ref = {
                "unit_id": unit_id,
                "binding_no": binding_no,
                "binding_source": binding_source,
                "script_line": str(start_line + offset),
                "source": "号令卷轴/绑定成长塔脚本",
            }
            block_refs[variable].append(ref)
            pending_binding[variable] = ""

        for variable, refs in block_refs.items():
            binding_numbers = {int(ref["binding_no"]) for ref in refs}
            random_pool_limit = random_pool_limits.get(variable)
            is_complete_random_pool = (
                random_pool_limit is not None
                and binding_numbers == set(range(1, random_pool_limit + 1))
            )
            is_saved_binding = variable in stored_binding_vars
            is_legacy_binding = has_growth_binding_message
            if not (is_complete_random_pool or is_saved_binding or is_legacy_binding):
                continue
            recognized_pool_vars.add(variable)
            for ref in refs:
                unit_id = ref["unit_id"]
                old = by_unit.get(unit_id)
                if old is None or (
                    old.get("binding_source") != "bd"
                    and ref.get("binding_source") == "bd"
                ):
                    by_unit[unit_id] = ref

    # Some map compiler versions move the last random-pool branch into a
    # helper taking an explicit player argument.  The pool assignment and the
    # first branches remain in the main action, while the helper uses
    # GetPlayerId(player)+1 and the native SetPlayerTechMaxAllowed signature.
    # Join that helper back to an already recognised growth pool; never accept
    # an unrelated complete random pool solely because it has the same shape.
    global_pool_limits = {
        match.group(1): int(match.group(2))
        for match in re.finditer(
            r'set\s+([A-Za-z][A-Za-z0-9_]*)\['
            r'GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]\s*=\s*'
            r'GetRandomInt\(\s*1\s*,\s*(\d+)\s*\)',
            script_text,
        )
        if int(match.group(2)) > 0
    }
    for start_line, _end_line, block in iter_function_blocks(analyzer, script_text):
        header = block[0] if block else ""
        parameters = set(re.findall(r'\bplayer\s+([A-Za-z][A-Za-z0-9_]*)', header))
        if not parameters:
            continue
        pending: dict[str, tuple[str, str]] = {}
        for offset, line in enumerate(block):
            for variable in recognized_pool_vars:
                limit = global_pool_limits.get(variable)
                if not limit:
                    continue
                match = re.search(
                    rf'{re.escape(variable)}\[GetPlayerId\(([A-Za-z][A-Za-z0-9_]*)\)\+1\]'
                    r'\s*==\s*(\d+)',
                    line,
                )
                if match and match.group(1) in parameters and 1 <= int(match.group(2)) <= limit:
                    pending[variable] = (match.group(1), match.group(2))
            unlock = re.search(
                r'SetPlayerTechMaxAllowed\(\s*([A-Za-z][A-Za-z0-9_]*)\s*,'
                r'\s*(\$[0-9A-Fa-f]{8})\s*,\s*-1\s*\)',
                line,
            )
            active = [
                (variable, player_name, binding_no)
                for variable, (player_name, binding_no) in pending.items()
                if unlock and player_name == unlock.group(1)
            ]
            if not unlock or len(active) != 1:
                continue
            variable, _player_name, binding_no = active[0]
            unit_id = analyzer.rawcode_from_int_literal(unlock.group(2))
            if re.fullmatch(r'[A-Za-z0-9]{4}', unit_id):
                by_unit.setdefault(
                    unit_id,
                    {
                        "unit_id": unit_id,
                        "binding_no": binding_no,
                        "binding_source": variable,
                        "script_line": str(start_line + offset),
                        "source": "成长塔随机池辅助分支脚本",
                    },
                )
            pending.pop(variable, None)

    return sorted(by_unit.values(), key=lambda item: int(item.get("binding_no") or 9999))


def extract_complete_random_tower_pool_refs(
    analyzer, script_path: Path
) -> list[dict[str, str]]:
    if not script_path.exists():
        return []
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    by_unit: dict[str, dict[str, str]] = {}
    pool_order = 0
    for start_line, _end_line, block in iter_function_blocks(analyzer, script_text):
        joined = "\n".join(block)
        pool_limits = {
            match.group(1): int(match.group(2))
            for match in re.finditer(
                r'set\s+([A-Za-z][A-Za-z0-9_]*)\['
                r'GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]\s*=\s*'
                r'GetRandomInt\(\s*1\s*,\s*(\d+)\s*\)',
                joined,
            )
            if int(match.group(2)) > 0
        }
        if not pool_limits:
            continue
        pending: dict[str, str] = {}
        refs_by_pool: dict[str, list[dict[str, str]]] = {
            variable: [] for variable in pool_limits
        }
        for offset, line in enumerate(block):
            for variable in pool_limits:
                match = re.search(
                    rf'{re.escape(variable)}\[GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]'
                    r'\s*==\s*(\d+)',
                    line,
                )
                if match:
                    pending[variable] = match.group(1)
            unlock = re.search(
                r'SetPlayerTechMaxAllowedSwap\((\$[0-9A-Fa-f]{8}),\s*-1\s*,\s*GetTriggerPlayer\(\)\)',
                line,
            )
            active = [variable for variable in pool_limits if pending.get(variable)]
            if not unlock or len(active) != 1:
                continue
            variable = active[0]
            unit_id = analyzer.rawcode_from_int_literal(unlock.group(1))
            if re.fullmatch(r'[A-Za-z0-9]{4}', unit_id):
                refs_by_pool[variable].append(
                    {
                        "unit_id": unit_id,
                        "binding_no": pending[variable],
                        "binding_source": variable,
                        "script_line": str(start_line + offset),
                        "source": "完整随机塔池脚本",
                    }
                )
            pending[variable] = ""
        for variable, refs in refs_by_pool.items():
            expected = set(range(1, pool_limits[variable] + 1))
            actual = {int(ref["binding_no"]) for ref in refs}
            if actual != expected:
                continue
            pool_order += 1
            for ref in refs:
                ref["pool_order"] = str(pool_order)
                by_unit.setdefault(ref["unit_id"], ref)
    return sorted(
        by_unit.values(),
        key=lambda item: (
            int(item.get("pool_order") or 9999),
            int(item.get("binding_no") or 9999),
        ),
    )


def extract_classified_tower_refs(analyzer, script_path: Path) -> list[dict[str, str]]:
    growth_ids = {
        item["unit_id"] for item in extract_growth_tower_refs(analyzer, script_path)
    }
    refs = [
        item
        for item in extract_complete_random_tower_pool_refs(analyzer, script_path)
        if item["unit_id"] not in growth_ids
    ]
    seen = {item["unit_id"] for item in refs}
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    for offset, unit_id in enumerate(("h039", "h05H", "h03D", "h05G"), start=1):
        if unit_id in seen:
            continue
        literal = "$" + unit_id.encode("latin1").hex().upper()
        match = re.search(
            rf'call\s+nI\([^\n]*,{re.escape(literal)}(?:,|\))',
            script_text,
        )
        if not match:
            continue
        refs.append(
            {
                "unit_id": unit_id,
                "binding_no": str(900 + offset),
                "binding_source": "evolution_replace",
                "script_line": str(script_text.count("\n", 0, match.start()) + 1),
                "source": "辅助塔联动进化替换脚本",
            }
        )
        seen.add(unit_id)
    return refs


CLASSIFIED_EVOLUTION_TOWERS = (
    ("h039", "小熊猫塔（风）"),
    ("h05H", "巫师塔（暗黑）"),
    ("h03D", "小熊猫塔（火）"),
    ("h05G", "巫师塔（光明）"),
)


def ensure_classified_evolution_refs(
    refs: list[dict[str, str]],
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
) -> list[dict[str, str]]:
    result = [dict(item) for item in refs]
    seen = {item.get("unit_id", "") for item in result}
    defined_ids = (
        set(ui_rows)
        | set(balance_rows)
        | set(weapon_rows)
        | set(unit_txt)
        | set(unit_ability_rows)
    )
    for offset, (unit_id, _tower_name) in enumerate(
        CLASSIFIED_EVOLUTION_TOWERS,
        start=1,
    ):
        if unit_id in seen or unit_id not in defined_ids:
            continue
        result.append(
            {
                "unit_id": unit_id,
                "binding_no": str(900 + offset),
                "binding_source": "evolution_unit_definition",
                "script_line": "",
                "source": "辅助塔联动进化单位定义",
            }
        )
        seen.add(unit_id)
    return result


def build_tower_rows(
    analyzer,
    refs: list[dict[str, str]],
    category: str,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
    ability_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    ability_lookup = ability_lookup_from_rows(ability_rows)
    rows: list[dict[str, str]] = []
    for ref in refs:
        unit_id = ref.get("unit_id", "")
        if not unit_id:
            continue
        data = analyzer.unit_data_row(unit_id, ui_rows, balance_rows, weapon_rows, unit_txt)
        ability_summary = unit_ability_summary(unit_id, unit_ability_rows, ability_lookup)
        if category == "英雄塔":
            if ref.get("recognition_kind") == "confirmed_direct_build":
                mechanism = "独立英雄塔建造链路"
                note = "由炼金塔本体、战斗英雄和同一建造动作共同确认"
            else:
                mechanism = "英雄卷轴(I030)随机池"
                note = "疑似由英雄卷轴 I030 随机解锁脚本识别，需要人工核对"
        else:
            mechanism = f"成长塔绑定(Qf={ref.get('binding_no', '')})"
            note = "疑似由号令卷轴/绑定成长塔脚本识别，需要人工核对"
        if ability_summary:
            mechanism += f"；技能: {ability_summary}"

        rows.append(
            {
                "分类": category,
                "单位ID": unit_id,
                "名称": data.get("名称", unit_id),
                "等级": data.get("等级", ""),
                "生命值": data.get("生命", ""),
                "护甲值": data.get("护甲值", ""),
                "护甲类型": data.get("护甲类型", ""),
                "移动速度": data.get("移动速度", ""),
                "攻击力": data.get("攻击力", ""),
                "攻击类型": data.get("攻击类型", ""),
                "攻击间隔": data.get("攻击间隔", ""),
                "攻击范围": data.get("攻击范围", ""),
                "攻击力明细": data.get("攻击力明细", ""),
                "攻击类型明细": data.get("攻击类型明细", ""),
                "攻击间隔明细": data.get("攻击间隔明细", ""),
                "攻击范围明细": data.get("攻击范围明细", ""),
                "技能/机制": mechanism,
                "来源文件": "war3map.j; Units/Unit*.slk",
                "脚本行": ref.get("script_line", ""),
                "备注": note,
            }
        )
    return rows


def build_hero_tower_rows(
    analyzer,
    raw_dir: Path,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
    ability_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    refs = extract_item_unlock_refs(analyzer, raw_dir / "war3map.j", "I030", "英雄卷轴 I030 随机解锁脚本")
    if not refs:
        refs = [
            {"unit_id": unit_id, "script_line": "", "source": "Units/UnitAbilities.slk heroAbilList", "item_id": ""}
            for unit_id, fields in sorted(unit_ability_rows.items())
            if compact_record(fields.get("heroAbilList"))
        ]
    seen = {ref.get("unit_id", "") for ref in refs}
    for ref in extract_confirmed_direct_hero_refs(
        analyzer,
        raw_dir / "war3map.j",
        unit_txt,
        unit_ability_rows,
    ):
        if ref["unit_id"] not in seen:
            refs.append(ref)
            seen.add(ref["unit_id"])
    return build_tower_rows(
        analyzer,
        refs,
        "英雄塔",
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )


def build_growth_tower_rows(
    analyzer,
    raw_dir: Path,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
    ability_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    refs = extract_growth_tower_refs(analyzer, raw_dir / "war3map.j")
    return build_tower_rows(
        analyzer,
        refs,
        "成长塔",
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )


def build_classified_tower_rows(
    analyzer,
    raw_dir: Path,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
    unit_ability_rows: dict[str, dict[str, str]],
    ability_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    refs = ensure_classified_evolution_refs(
        extract_classified_tower_refs(analyzer, raw_dir / "war3map.j"),
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
    )
    return build_tower_rows(
        analyzer,
        refs,
        "分类塔",
        ui_rows,
        balance_rows,
        weapon_rows,
        unit_txt,
        unit_ability_rows,
        ability_rows,
    )


def build_search_index(version: str, tables: dict[str, list[dict[str, str]]]) -> list[dict[str, str]]:
    records: list[dict[str, str]] = []
    mvp_tables = build_mvp_tables(tables)

    for row in mvp_tables["monster_clean"]:
        mechanism = " ".join(
            part
            for part in [
                compact_record(row.get("是否Boss/特殊怪")),
                compact_record(row.get("备注")),
            ]
            if part
        )
        records.append(
            {
                "version": version,
                "data_type": "怪物",
                "unit_id": row_value(row, "单位ID"),
                "name": compact_record(row.get("怪物名称")),
                "wave": compact_record(row.get("波次")),
                "attack": compact_record(row.get("攻击力")),
                "attack_type": compact_record(row.get("攻击类型")),
                "attack_interval": compact_record(row.get("攻击间隔")),
                "attack_range": compact_record(row.get("攻击范围")),
                "attack_detail": compact_record(row.get("攻击力")),
                "attack_type_detail": compact_record(row.get("攻击类型")),
                "attack_interval_detail": compact_record(row.get("攻击间隔")),
                "attack_range_detail": compact_record(row.get("攻击范围")),
                "hp": compact_record(row.get("生命值")),
                "armor_type": compact_record(row.get("护甲类型")),
                "skill_mechanism": mechanism,
                "source_file": "",
                "note": compact_record(row.get("备注")),
            }
        )

    for row in mvp_tables["tower_clean"]:
        tower_type = row_value(row, "塔类型") or "塔"
        records.append(
            {
                "version": version,
                "data_type": tower_type,
                "tower_type": tower_type,
                "unit_id": compact_record(row.get("单位ID")),
                "name": compact_record(row.get("塔名称")),
                "wave": "",
                "attack": compact_record(row.get("攻击力")),
                "attack_type": compact_record(row.get("攻击类型")),
                "attack_interval": compact_record(row.get("攻击间隔")),
                "attack_range": compact_record(row.get("攻击范围")),
                "attack_detail": compact_record(row.get("攻击力")),
                "attack_type_detail": compact_record(row.get("攻击类型")),
                "attack_interval_detail": compact_record(row.get("攻击间隔")),
                "attack_range_detail": compact_record(row.get("攻击范围")),
                "hp": compact_record(row.get("生命值")),
                "armor_type": compact_record(row.get("护甲类型")),
                "skill_mechanism": compact_record(row.get("技能列表")),
                "source_file": "",
                "note": compact_record(row.get("备注")),
            }
        )

    for row in mvp_tables["skill_clean"]:
        skill_name = row_value(row, "技能名") or row_value(row, "技能ID")
        owner = row_value(row, "所属单位")
        details = "；".join(
            part
            for part in [
                "技能ID: " + row_value(row, "技能ID") if row_value(row, "技能ID") else "",
                row_value(row, "技能说明"),
                "范围: " + row_value(row, "范围") if row_value(row, "范围") else "",
                "目标: " + row_value(row, "目标") if row_value(row, "目标") else "",
            ]
            if part
        )
        record = (
            {
                "version": version,
                "data_type": "技能",
                "tower_type": compact_record(row.get("数据归属")),
                "unit_id": compact_record(row.get("单位ID")),
                "ability_id": compact_record(row.get("技能ID")),
                "name": f"{owner} - {skill_name}".strip(" -"),
                "wave": "",
                "attack": compact_record(row.get("伤害/数值")),
                "attack_type": "技能",
                "attack_interval": compact_record(row.get("冷却")),
                "attack_range": compact_record(row.get("范围")),
                "attack_detail": compact_record(row.get("伤害/数值")),
                "attack_type_detail": "技能",
                "attack_interval_detail": compact_record(row.get("冷却")),
                "attack_range_detail": compact_record(row.get("范围")),
                "hp": "",
                "armor_type": compact_record(row.get("数据归属")),
                "skill_mechanism": details,
                "source_file": "",
                "note": compact_record(row.get("备注")),
            }
        )
        records.append(record)

    for row in mvp_tables["update_notice"]:
        records.append(
            {
                "version": version,
                "data_type": "更新公告",
                "name": compact_record(row.get("标题")) or "更新公告",
                "wave": "",
                "attack": "",
                "attack_type": "",
                "attack_interval": "",
                "hp": "",
                "armor_type": "",
                "skill_mechanism": compact_record(row.get("内容")),
                "source_file": "",
                "note": "可信度: " + (compact_record(row.get("可信度")) or "疑似"),
            }
        )

    for index, record in enumerate(records, start=1):
        for key, value in list(record.items()):
            if contains_jass_code(value):
                record[key] = ""
        record["record_id"] = f"{version}:{index:05d}"
        record["search_text"] = " ".join(str(value) for value in record.values() if value)
    return records


def version_time_map(version_entries: list[dict[str, Any]] | None = None) -> dict[str, float]:
    times: dict[str, float] = {}
    for entry in version_entries or []:
        version = compact_record(entry.get("version"))
        if not version:
            continue
        try:
            stamp = float(entry.get("source_modified_timestamp") or 0)
        except (TypeError, ValueError):
            stamp = 0
        if stamp:
            times[version] = stamp
    return times


def version_sort_key(version: str, source_times: dict[str, float] | None = None) -> tuple[int, float, str]:
    if source_times and version in source_times:
        return (3, source_times[version], version)
    match = re.search(r"_(\d{8})_(\d{6})(?:_\d+)?$", version)
    if match:
        return (2, float(f"{match.group(1)}{match.group(2)}"), version)
    qcloud_match = re.search(r"qcloud_(\d+)", version, re.I)
    if qcloud_match:
        return (1, float(qcloud_match.group(1)), version)
    return (0, 0.0, version)


def comparable_record_key(record: dict[str, str]) -> tuple[str, str, str, str] | None:
    data_type = compact_record(record.get("data_type"))
    if data_type not in COMPARABLE_TYPES:
        return None
    name = compact_record(record.get("name"))
    if not name:
        return None
    if data_type == "塔技能":
        wave = compact_record(record.get("tower_type"))
        unit_id = ":".join(
            part
            for part in [
                compact_record(record.get("unit_id")),
                compact_record(record.get("ability_id")),
            ]
            if part
        )
        tower_name = name.split(" - ", 1)[0]
        return (data_type, wave, unit_id, tower_name)
    wave = compact_record(record.get("wave")) if data_type in {"怪物", "抓取"} else ""
    unit_id = compact_record(record.get("unit_id")) if data_type in {"怪物", "抓取", "英雄塔", "成长塔"} else ""
    return (data_type, wave, unit_id, name)


def refresh_search_text(records: list[dict[str, str]]) -> None:
    for record in records:
        record["search_text"] = " ".join(str(value) for value in record.values() if value)


def record_compare_signature(record: dict[str, str]) -> tuple[str, ...]:
    return tuple(compact_record(record.get(field)) for field, _ in CHANGE_FIELDS)


def annotate_version_changes(
    records: list[dict[str, str]],
    version_entries: list[dict[str, Any]] | None = None,
) -> list[dict[str, str]]:
    for record in records:
        record.setdefault("is_changed", "")
        record.setdefault("change_status", "")
        record.setdefault("change_summary", "")
        record.setdefault("compare_base_version", "")

    source_times = version_time_map(version_entries)
    versions = sorted(
        {compact_record(record.get("version")) for record in records if compact_record(record.get("version"))},
        key=lambda version: version_sort_key(version, source_times),
    )
    records_by_version: dict[str, list[dict[str, str]]] = {
        version: [record for record in records if compact_record(record.get("version")) == version]
        for version in versions
    }

    previous_index: dict[tuple[str, str, str, str], list[dict[str, str]]] = {}
    previous_version = ""
    for version in versions:
        current_records = records_by_version.get(version, [])
        current_index: dict[tuple[str, str, str, str], list[dict[str, str]]] = {}
        for record in current_records:
            key = comparable_record_key(record)
            if key is not None:
                current_index.setdefault(key, []).append(record)

        if previous_index:
            for record in current_records:
                key = comparable_record_key(record)
                if key is None:
                    continue
                old_candidates = previous_index.get(key, [])
                if not old_candidates:
                    record["is_changed"] = "1"
                    record["change_status"] = "新增"
                    record["compare_base_version"] = previous_version
                    record["change_summary"] = f"新版本新增: {record.get('name', '')}"
                    continue
                current_signature = record_compare_signature(record)
                if any(record_compare_signature(old) == current_signature for old in old_candidates):
                    continue

                old = old_candidates[0]

                changes: list[str] = []
                for field, label in CHANGE_FIELDS:
                    old_value = compact_record(old.get(field))
                    new_value = compact_record(record.get(field))
                    if old_value != new_value:
                        changes.append(f"{label}: {old_value or '空'} -> {new_value or '空'}")
                if changes:
                    record["is_changed"] = "1"
                    record["change_status"] = "变更"
                    record["compare_base_version"] = previous_version
                    record["change_summary"] = "；".join(changes[:6])

        previous_index = current_index
        previous_version = version

    refresh_search_text(records)
    return records


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def backup_file(path: Path) -> Path | None:
    if not path.exists():
        return None
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup = path.with_name(f"{path.stem}.bak_{stamp}{path.suffix}")
    shutil.copy2(path, backup)
    return backup


def version_entry_from_metadata(version_dir: Path, metadata: dict[str, Any], success: bool = True, error: str = "") -> dict[str, Any]:
    source_map = str(metadata.get("source_map", ""))
    source_path = preferred_source_map(metadata)
    source_time = source_time_info(source_path)
    sha = str(metadata.get("file_sha256", ""))
    if not sha and source_path is not None:
        try:
            sha = file_sha256(source_path)
        except OSError:
            sha = ""
    return {
        "version": metadata.get("version", version_dir.name),
        "map_file": metadata.get("source_file", ""),
        "imported_at": metadata.get("imported_at", ""),
        **source_time,
        "record_count": metadata.get("index_records", 0),
        "source_map": source_map,
        "file_sha256": sha,
        "success": success,
        "error": error,
    }


def collect_version_entries(data_dir: Path) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for version_dir in sorted((data_dir / "versions").glob("*")):
        metadata_path = version_dir / "version_info.json"
        if not metadata_path.exists():
            metadata_path = version_dir / "version.json"
        if not metadata_path.exists():
            continue
        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        except Exception as exc:
            entries.append(
                {
                    "version": version_dir.name,
                    "map_file": "",
                    "imported_at": "",
                    "record_count": 0,
                    "source_map": "",
                    "file_sha256": "",
                    "success": False,
                    "error": f"读取 {metadata_path.name} 失败: {exc}",
                }
            )
            continue
        entries.append(version_entry_from_metadata(version_dir, metadata))
    return entries


def update_global_index(data_dir: Path, extra_version_entries: list[dict[str, Any]] | None = None) -> tuple[int, int]:
    all_records: list[dict[str, str]] = []
    version_count = 0
    for index_path in sorted((data_dir / "versions").glob("*/index/search_index.json")):
        try:
            records = json.loads(index_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(records, list):
            version_count += 1
            all_records.extend(records)

    version_entries = collect_version_entries(data_dir)
    known_versions = {str(entry.get("version", "")) for entry in version_entries}
    for version in sorted({record.get("version", "") for record in all_records if record.get("version")}):
        if version in known_versions:
            continue
        version_entries.append(
            {
                "version": version,
                "map_file": "",
                "imported_at": "",
                "source_modified_at": "",
                "source_modified_timestamp": 0,
                "record_count": sum(1 for record in all_records if record.get("version") == version),
                "source_map": "",
                "file_sha256": "",
                "success": True,
                "error": "",
            }
        )
    if extra_version_entries:
        version_entries.extend(extra_version_entries)

    entry_by_version = {str(entry.get("version", "")): entry for entry in version_entries}
    for record in all_records:
        entry = entry_by_version.get(str(record.get("version", "")), {})
        if entry.get("source_modified_at"):
            record["source_modified_at"] = str(entry.get("source_modified_at", ""))
        if entry.get("source_modified_timestamp"):
            record["source_modified_timestamp"] = str(entry.get("source_modified_timestamp", ""))
        # MVP 阶段普通总索引只放 clean 数据，不做复杂版本对比标记。
        for key in ("is_changed", "change_status", "change_summary", "previous_version"):
            record.pop(key, None)
    refresh_search_text(all_records)

    root_index = data_dir / "index"
    backup_file(root_index / "all_search_index.json")
    backup_file(root_index / "all_search_index.js")
    write_json(root_index / "search_index.json", all_records)
    write_json(root_index / "all_search_index.json", all_records)
    all_js = (
        "window.GREEN_LOOP_ALL_SEARCH_INDEX = "
        + json.dumps(all_records, ensure_ascii=False)
        + ";\n"
    )
    (root_index / "all_search_index.js").write_text(all_js, encoding="utf-8")
    (root_index / "search_index.js").write_text(
        "window.GREEN_LOOP_SEARCH_INDEX = "
        + json.dumps(all_records, ensure_ascii=False)
        + ";\n",
        encoding="utf-8",
    )
    write_json(root_index / "versions.json", version_entries)
    return len(all_records), version_count


def rebuild_version_index(version_dir: Path) -> int:
    analyzer = load_analyzer()
    raw_dir = version_dir / "raw"
    tables_dir = version_dir / "tables"
    index_dir = version_dir / "index"
    if not raw_dir.exists():
        return 0
    metadata_path = version_dir / "version_info.json"
    legacy_metadata_path = version_dir / "version.json"
    metadata: dict[str, Any] = {}
    if not metadata_path.exists():
        metadata_path = legacy_metadata_path
    if metadata_path.exists():
        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        except Exception:
            metadata = {}
    source_path = preferred_source_map(metadata)
    tables = load_tables(analyzer, raw_dir)
    write_tables(analyzer, tables_dir, tables)
    tower_profile_stats = write_tower_profiles_for_version(analyzer, version_dir, tables)
    records = build_search_index(version_dir.name, tables)
    write_json(index_dir / "search_index.json", records)

    metadata.setdefault("version", version_dir.name)
    metadata["tables"] = {name: len(rows) for name, rows in tables.items()}
    metadata["mvp_tables"] = mvp_table_counts(tables)
    metadata["tower_profiles"] = tower_profile_stats
    metadata["index_records"] = len(records)
    metadata["rebuilt_at"] = datetime.now().strftime("%Y%m%d_%H%M%S")
    metadata.update(source_time_info(source_path))
    write_json(version_dir / "version_info.json", metadata)
    write_json(legacy_metadata_path, metadata)
    return len(records)


def rebuild_all_version_indexes(data_dir: Path) -> dict[str, int]:
    rebuilt: dict[str, int] = {}
    for version_dir in sorted((data_dir / "versions").glob("*")):
        if not version_dir.is_dir():
            continue
        try:
            count = rebuild_version_index(version_dir)
        except Exception:
            continue
        if count:
            rebuilt[version_dir.name] = count
    return rebuilt


def import_map(map_path: Path, data_dir: Path, file_hash: str | None = None) -> dict[str, Any]:
    analyzer = load_analyzer()
    map_path = map_path.resolve()
    if not map_path.exists():
        raise FileNotFoundError(f"地图文件不存在: {map_path}")
    if file_hash is None:
        file_hash = file_sha256(map_path)

    archive = analyzer.MpqArchive(map_path)
    map_info = read_map_info(analyzer, archive, map_path)
    version, version_dir, imported_at = make_version_dir(data_dir, map_path, map_info)
    raw_dir = version_dir / "raw"
    tables_dir = version_dir / "tables"
    index_dir = version_dir / "index"
    raw_dir.mkdir(parents=True, exist_ok=True)
    tables_dir.mkdir(parents=True, exist_ok=True)
    index_dir.mkdir(parents=True, exist_ok=True)

    extracted = analyzer.extract_known_files(archive, raw_dir)
    tables = load_tables(analyzer, raw_dir)
    write_tables(analyzer, tables_dir, tables)
    tower_profile_stats = write_tower_profiles_for_version(analyzer, version_dir, tables)
    records = build_search_index(version, tables)
    write_json(index_dir / "search_index.json", records)

    metadata = {
        "version": version,
        "imported_at": imported_at,
        "source_map": str(map_path),
        "source_file": map_path.name,
        "file_sha256": file_hash,
        **source_time_info(map_path),
        "map_info": map_info,
        "extracted_files": len(extracted),
        "tables": {name: len(rows) for name, rows in tables.items()},
        "mvp_tables": mvp_table_counts(tables),
        "tower_profiles": tower_profile_stats,
        "index_records": len(records),
        "parse_note": "第一阶段索引用于本地检索；技能效果、特殊机制仍可能需要结合脚本人工核对。",
    }
    write_json(version_dir / "version.json", metadata)
    write_json(version_dir / "version_info.json", metadata)
    total_records, version_count = update_global_index(data_dir)
    metadata["global_index_records"] = total_records
    metadata["global_versions"] = version_count
    write_json(version_dir / "version.json", metadata)
    write_json(version_dir / "version_info.json", metadata)
    return metadata


def ensure_search_page(root: Path) -> Path:
    source = root / "search.html"
    if not source.exists():
        raise FileNotFoundError("缺少 search.html，请确认项目文件完整。")
    return source


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="导入绿色循环圈外传地图并生成本地检索索引")
    parser.add_argument("map", type=Path, help=".w3x/.w3m 地图文件路径")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data", help="数据根目录，默认 data")
    args = parser.parse_args(argv)

    data_dir = args.data_dir if args.data_dir.is_absolute() else (ROOT / args.data_dir)
    metadata = import_map(args.map, data_dir)
    search_page = ensure_search_page(ROOT)

    print(f"导入完成: {metadata['version']}")
    print(f"版本目录: {data_dir / 'versions' / metadata['version']}")
    print(f"原始解包: {data_dir / 'versions' / metadata['version'] / 'raw'}")
    print(f"表格目录: {data_dir / 'versions' / metadata['version'] / 'tables'}")
    print(f"版本索引: {data_dir / 'versions' / metadata['version'] / 'index' / 'search_index.json'}")
    print(f"总索引: {data_dir / 'index' / 'all_search_index.json'}")
    print(f"检索页面: {search_page}")
    print(f"本版本索引条数: {metadata['index_records']}")
    print(f"总索引条数: {metadata['global_index_records']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
