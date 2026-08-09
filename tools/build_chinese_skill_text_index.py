#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成全地图中文技能描述索引。

第一阶段只做文本索引：读取 data/current/raw，不修改地图，不推导技能效果。
脚本文字和动态拼接文字统一标记为需要人工核对。
"""

from __future__ import annotations

import argparse
import csv
import importlib.util
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_VERSION_DIR = ROOT / "data" / "current"
ANALYZE_W3X_PATH = ROOT / "tools" / "analyze_w3x.py"


COLUMNS = [
    "version",
    "text_type",
    "text",
    "source_file",
    "source_line",
    "raw_field",
    "ability_id",
    "ability_name",
    "tower_id",
    "tower_name",
    "tower_type",
    "is_game_tooltip",
    "is_script_generated",
    "confidence",
    "needs_manual_review",
    "notes",
]

COVERAGE_COLUMNS = [
    "source_file",
    "source_line",
    "raw_field",
    "text",
    "reason",
    "has_skill_keyword",
    "indexed_rows_on_line",
    "notes",
]


TOOLTIP_FIELDS = {
    "tip",
    "ubertip",
    "researchtip",
    "researchubertip",
    "awakentip",
    "revivetip",
    "blzsetabilitytooltip",
    "blzsetabilityextendedtooltip",
    "blzsetabilityresearchtooltip",
    "blzsetabilityresearchextendedtooltip",
    "jp:215",
    "jp:218",
}

DETAIL_FIELDS = {
    "ubertip",
    "researchubertip",
    "blzsetabilityextendedtooltip",
    "blzsetabilityresearchextendedtooltip",
    "jp:218",
}

BUTTON_FIELDS = {
    "tip",
    "researchtip",
    "awakentip",
    "revivetip",
    "blzsetabilitytooltip",
    "blzsetabilityresearchtooltip",
    "jp:215",
}

SKILL_TEXT_TYPES = {
    "skill_button",
    "skill_detail",
    "skill_learn",
    "skill_upgrade",
    "talent_description",
    "damage_description",
    "cooldown_description",
    "range_description",
    "probability_description",
    "trigger_condition",
    "skill_related_text",
}

SKILL_KEYWORDS = (
    "技能",
    "伤害",
    "冷却",
    "CD",
    "范围",
    "概率",
    "几率",
    "触发",
    "攻击时",
    "施放",
    "学习",
    "升级",
    "天赋",
    "召唤",
    "护甲",
    "力量",
    "敏捷",
    "智力",
    "魔法",
    "木材",
    "金币",
)

MOJIBAKE_MARKERS = (
    "锛",
    "銆",
    "鍦",
    "鐨",
    "榄",
    "浼",
    "鎶",
    "绋",
    "闇",
    "缁",
    "璁",
    "姒",
    "鍑",
    "鍗",
    "鏁",
    "鍚",
    "濉",
    "鑻",
    "瀛",
    "绾",
)

CHINESE_RE = re.compile(r"[\u4e00-\u9fff]")
RAWCODE_RE = re.compile(r"^[A-Za-z0-9]{4}$")
HEX_LITERAL_RE = re.compile(r"\$[0-9A-Fa-f]{8}")
JASS_STRING_RE = re.compile(r'"((?:[^"\\]|\\.)*)"')


def has_chinese(value: str) -> bool:
    return bool(CHINESE_RE.search(value or ""))


def chinese_count(value: str) -> int:
    return len(CHINESE_RE.findall(value or ""))


def mojibake_count(value: str) -> int:
    return sum(value.count(marker) for marker in MOJIBAKE_MARKERS) + value.count("\ufffd") * 5


def text_score(value: str) -> int:
    return chinese_count(value) * 2 - mojibake_count(value) * 8


def repair_mojibake(value: str) -> str:
    """修复“UTF-8 被当成 GBK 读出”的常见乱码。"""
    best = value
    best_score = text_score(value)
    for encoding in ("gb18030", "cp936"):
        try:
            candidate = value.encode(encoding).decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            continue
        score = text_score(candidate)
        if score > best_score + 6:
            best = candidate
            best_score = score
    return best


def decode_bytes(raw: bytes) -> tuple[str, str]:
    candidates: list[tuple[int, str, str]] = []
    for encoding in ("utf-8-sig", "utf-8", "gb18030", "big5", "latin1"):
        try:
            text = raw.decode(encoding)
        except UnicodeDecodeError:
            continue
        repaired = repair_mojibake(text)
        suffix = "+mojibake_repair" if repaired != text else ""
        candidates.append((text_score(repaired), repaired, encoding + suffix))
    if not candidates:
        text = raw.decode("utf-8", errors="replace")
        return repair_mojibake(text), "utf-8-replace"
    candidates.sort(key=lambda item: item[0], reverse=True)
    return candidates[0][1], candidates[0][2]


def read_text_smart(path: Path) -> tuple[str, str]:
    return decode_bytes(path.read_bytes())


def compact(value: Any) -> str:
    text = "" if value is None else str(value)
    text = repair_mojibake(text)
    text = text.replace("\x00", "")
    text = re.sub(r"\|c[0-9a-fA-F]{8}", "", text)
    text = text.replace("|r", "").replace("|R", "")
    text = text.replace("|n", " ").replace("\\n", " ").replace("\r", " ").replace("\n", " ")
    text = text.strip().strip('"')
    return re.sub(r"\s+", " ", text).strip()


def rawcode_from_int_literal(literal: str) -> str:
    text = literal.strip().removeprefix("$")
    if len(text) != 8:
        return ""
    try:
        return int(text, 16).to_bytes(4, "big").decode("latin1")
    except Exception:
        return ""


def rawcodes_in_text(value: str) -> list[str]:
    result: list[str] = []
    for literal in HEX_LITERAL_RE.findall(value or ""):
        rawcode = rawcode_from_int_literal(literal)
        if RAWCODE_RE.fullmatch(rawcode or "") and rawcode not in result:
            result.append(rawcode)
    return result


def is_rawcode(value: str) -> bool:
    return bool(RAWCODE_RE.fullmatch(value or ""))


def bool_from_cell(value: Any) -> bool:
    text = str(value or "").strip().lower()
    return text in {"1", "true", "yes", "y", "是"}


def row_value(row: dict[str, Any], *keys: str) -> str:
    lower_map = {str(key).lower(): value for key, value in row.items()}
    for key in keys:
        if key in row and compact(row[key]):
            return compact(row[key])
        value = lower_map.get(key.lower())
        if compact(value):
            return compact(value)
    return ""


def read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return [dict(row) for row in csv.DictReader(handle)]


def load_version(version_dir: Path) -> str:
    path = version_dir / "version_info.json"
    if not path.exists():
        return version_dir.name
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return version_dir.name
    return compact(data.get("version")) or compact(data.get("name")) or version_dir.name


def load_tower_lookup(version_dir: Path) -> dict[str, Any]:
    ability_links: dict[str, list[dict[str, Any]]] = defaultdict(list)
    tower_info: dict[str, dict[str, str]] = {}
    ability_names: dict[str, str] = {}

    binding_paths = [
        version_dir / "tables" / "tower_skill_bindings.csv",
        version_dir / "tower_skill_bindings.csv",
    ]
    for path in binding_paths:
        for row in read_csv_rows(path):
            ability_id = row_value(row, "ability_id", "技能ID")
            tower_id = row_value(row, "tower_id", "单位ID", "单元ID")
            if not ability_id:
                continue
            item = {
                "tower_id": tower_id,
                "tower_name": row_value(row, "tower_name", "塔名", "名称"),
                "tower_type": row_value(row, "tower_type", "塔类型", "分类"),
                "ability_name": row_value(row, "ability_name", "技能名", "技能名/模板"),
                "confidence": row_value(row, "confidence", "可信度"),
                "needs_manual_review": bool_from_cell(row.get("needs_manual_review", "")),
            }
            ability_links[ability_id].append(item)
            if item["ability_name"]:
                ability_names.setdefault(ability_id, item["ability_name"])
            if tower_id:
                tower_info.setdefault(
                    tower_id,
                    {
                        "tower_id": tower_id,
                        "tower_name": item["tower_name"] or tower_id,
                        "tower_type": item["tower_type"],
                    },
                )

    tower_sources = [
        (version_dir / "tables" / "hero_towers.csv", "hero_tower"),
        (version_dir / "hero_towers" / "hero_towers.csv", "hero_tower"),
        (version_dir / "tables" / "growth_towers.csv", "growth_tower"),
        (version_dir / "growth_towers" / "growth_towers.csv", "growth_tower"),
    ]
    for path, tower_type in tower_sources:
        for row in read_csv_rows(path):
            tower_id = row_value(row, "单位ID", "unit_id", "tower_id")
            if not tower_id:
                continue
            tower_info[tower_id] = {
                "tower_id": tower_id,
                "tower_name": row_value(row, "名称", "塔名", "name", "tower_name") or tower_id,
                "tower_type": tower_type,
            }

    return {
        "ability_links": ability_links,
        "tower_info": tower_info,
        "ability_names": ability_names,
    }


def classify_source_file(path: Path) -> str:
    name = path.name
    lower = name.lower()
    if lower.endswith("abilitystrings.txt"):
        return "ability_text_file"
    if lower.endswith("unitstrings.txt"):
        return "unit_text_file"
    if lower.endswith("itemstrings.txt"):
        return "item_text_file"
    if lower.endswith(".slk"):
        return "slk_table"
    if lower == "war3map.j":
        return "script"
    if lower == "war3map.wts":
        return "wts"
    if lower == "war3map.w3a":
        return "w3a_object_data"
    if lower.endswith(".txt"):
        return "text_file"
    return "binary_or_unknown"


def classify_text_type(raw_field: str, text: str, source_kind: str, ability_id: str, tower_id: str) -> str:
    field = (raw_field or "").lower()
    if source_kind == "unit_text_file":
        if tower_id:
            if "name" in field:
                return "tower_name"
            return "tower_description"
        if "name" in field:
            return "unit_name"
        return "unit_description"
    if source_kind == "item_text_file":
        if "name" in field:
            return "item_name"
        return "item_description"
    if field in DETAIL_FIELDS:
        return "skill_detail"
    if field in BUTTON_FIELDS:
        return "skill_button"
    if "name" == field or field.endswith(":name"):
        return "skill_name" if ability_id else "name_text"
    if "天赋" in text:
        return "talent_description"
    if "学习" in text and "技能" in text:
        return "skill_learn"
    if "升级" in text and "技能" in text:
        return "skill_upgrade"
    if "伤害" in text:
        return "damage_description"
    if "冷却" in text or "CD" in text:
        return "cooldown_description"
    if "范围" in text:
        return "range_description"
    if "概率" in text or "几率" in text:
        return "probability_description"
    if "触发" in text or "攻击时" in text or "施放" in text:
        return "trigger_condition"
    if ability_id:
        return "skill_related_text"
    if source_kind == "wts":
        return "wts_text"
    if source_kind == "item_text_file":
        return "item_text"
    return "chinese_text"


def is_game_tooltip(raw_field: str) -> bool:
    return (raw_field or "").lower() in TOOLTIP_FIELDS


def is_skill_like(row: dict[str, Any]) -> bool:
    return row["text_type"] in SKILL_TEXT_TYPES or bool(row.get("ability_id"))


def merge_link_values(links: list[dict[str, Any]], key: str) -> str:
    values: list[str] = []
    for link in links:
        value = compact(link.get(key))
        if value and value not in values:
            values.append(value)
    return ";".join(values)


def make_records(
    *,
    version: str,
    lookups: dict[str, Any],
    text: str,
    source_file: str,
    source_line: str | int,
    raw_field: str,
    source_kind: str,
    ability_id: str = "",
    tower_id: str = "",
    ability_name: str = "",
    is_script_generated: bool = False,
    notes: str = "",
) -> list[dict[str, Any]]:
    clean_text = compact(text)
    if not clean_text or not has_chinese(clean_text):
        return []

    ability_id = ability_id if is_rawcode(ability_id) else ""
    tower_id = tower_id if is_rawcode(tower_id) else ""
    ability_links = lookups["ability_links"].get(ability_id, []) if ability_id else []
    tower_info = lookups["tower_info"].get(tower_id, {}) if tower_id else {}

    if tower_id:
        links = [
            {
                "tower_id": tower_id,
                "tower_name": tower_info.get("tower_name", tower_id),
                "tower_type": tower_info.get("tower_type", ""),
                "ability_name": ability_name,
                "confidence": "high",
                "needs_manual_review": False,
            }
        ]
    else:
        links = ability_links

    linked_tower_id = merge_link_values(links, "tower_id")
    linked_tower_name = merge_link_values(links, "tower_name")
    tower_type = merge_link_values(links, "tower_type")
    inferred_ability_name = ability_name or lookups["ability_names"].get(ability_id, "") or merge_link_values(links, "ability_name")
    text_type = classify_text_type(raw_field, clean_text, source_kind, ability_id, linked_tower_id)

    if source_kind == "unit_text_file" and linked_tower_id and "塔本体说明" not in notes:
        notes = "; ".join(filter(None, [notes, "塔本体说明，不当作技能说明"]))

    confidence = "high"
    needs_review = False
    if is_script_generated:
        confidence = "medium"
        needs_review = True
        notes = "; ".join(filter(None, [notes, "脚本动态生成或动态拼接，需人工核对"]))
    if ability_id and not links and not tower_id:
        confidence = "medium" if confidence == "high" else confidence
        needs_review = True
        notes = "; ".join(filter(None, [notes, "已找到技能ID，但暂未关联到英雄塔/成长塔"]))
    if not ability_id and text_type in SKILL_TEXT_TYPES:
        confidence = "low"
        needs_review = True
        notes = "; ".join(filter(None, [notes, "疑似技能文字，但未找到技能ID"]))
    if any(link.get("needs_manual_review") for link in links):
        needs_review = True
    if source_kind == "w3a_object_data":
        needs_review = True
        notes = "; ".join(filter(None, [notes, "二进制对象修改无文本行号，source_line 为空"]))

    row = {
        "version": version,
        "text_type": text_type,
        "text": clean_text,
        "source_file": source_file,
        "source_line": str(source_line or ""),
        "raw_field": raw_field,
        "ability_id": ability_id,
        "ability_name": inferred_ability_name,
        "tower_id": linked_tower_id,
        "tower_name": linked_tower_name,
        "tower_type": tower_type,
        "is_game_tooltip": is_game_tooltip(raw_field),
        "is_script_generated": is_script_generated,
        "confidence": confidence,
        "needs_manual_review": needs_review,
        "notes": notes,
    }
    return [row]


def parse_section_text_file(path: Path, version: str, raw_dir: Path, lookups: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    text, encoding = read_text_smart(path)
    source_file = path.relative_to(raw_dir).as_posix()
    source_kind = classify_source_file(path)
    rows: list[dict[str, Any]] = []
    current_section = ""
    current_line = 0

    for line_number, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            current_section = line[1:-1].strip()
            current_line = line_number
            continue
        if current_section and "=" in line:
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip()
            ability_id = ""
            tower_id = ""
            if source_kind == "ability_text_file" and is_rawcode(current_section):
                ability_id = current_section
            elif source_kind == "unit_text_file" and current_section in lookups["tower_info"]:
                tower_id = current_section
            rows.extend(
                make_records(
                    version=version,
                    lookups=lookups,
                    text=value,
                    source_file=source_file,
                    source_line=line_number,
                    raw_field=key,
                    source_kind=source_kind,
                    ability_id=ability_id,
                    tower_id=tower_id,
                )
            )
        elif has_chinese(compact(line)):
            rows.extend(
                make_records(
                    version=version,
                    lookups=lookups,
                    text=line,
                    source_file=source_file,
                    source_line=line_number,
                    raw_field=current_section or "line",
                    source_kind=source_kind,
                    notes=f"非标准 key=value 文本；当前段落起始行 {current_line}" if current_section else "非标准文本行",
                )
            )
    audit = {"encoding": encoding, "status": "scanned", "records": len(rows), "notes": ""}
    return rows, audit


def parse_slk_value(value: str) -> str:
    value = value.strip()
    if value.startswith('"') and value.endswith('"'):
        value = value[1:-1].replace('""', '"')
    return value


def parse_slk_file(path: Path, version: str, raw_dir: Path, lookups: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    text, encoding = read_text_smart(path)
    source_file = path.relative_to(raw_dir).as_posix()
    source_kind = classify_source_file(path)
    headers: dict[int, str] = {}
    cells: dict[int, dict[int, tuple[str, int]]] = defaultdict(dict)
    last_x: int | None = None
    last_y = 1
    rows: list[dict[str, Any]] = []

    for line_number, line in enumerate(text.splitlines(), start=1):
        if not line.startswith("C;"):
            continue
        x: int | None = None
        y: int | None = None
        value: str | None = None
        for part in line.split(";")[1:]:
            if part.startswith("X"):
                try:
                    x = int(part[1:])
                    last_x = x
                except ValueError:
                    pass
            elif part.startswith("Y"):
                try:
                    y = int(part[1:])
                except ValueError:
                    pass
            elif part.startswith("K"):
                value = parse_slk_value(part[1:])
        if x is None:
            x = last_x
        if y is None:
            y = last_y
        else:
            last_y = y
        if x is None or value is None:
            continue
        if y == 1:
            headers[x] = value
        else:
            cells[y][x] = (value, line_number)

    first_header_col = min(headers, default=1)
    for row_cells in cells.values():
        object_id = row_cells.get(first_header_col, ("", 0))[0]
        if not is_rawcode(object_id):
            continue
        for x, (value, line_number) in row_cells.items():
            field = headers.get(x, str(x))
            clean_value = compact(value)
            if not has_chinese(clean_value):
                continue
            ability_id = object_id if path.name.lower().endswith("abilitydata.slk") else ""
            tower_id = object_id if object_id in lookups["tower_info"] else ""
            rows.extend(
                make_records(
                    version=version,
                    lookups=lookups,
                    text=clean_value,
                    source_file=source_file,
                    source_line=line_number,
                    raw_field=field,
                    source_kind=source_kind,
                    ability_id=ability_id,
                    tower_id=tower_id,
                    notes="SLK 表字段",
                )
            )
    audit = {"encoding": encoding, "status": "scanned", "records": len(rows), "notes": ""}
    return rows, audit


def parse_wts_file(path: Path, version: str, raw_dir: Path, lookups: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    text, encoding = read_text_smart(path)
    source_file = path.relative_to(raw_dir).as_posix()
    rows: list[dict[str, Any]] = []
    current_key = ""
    start_line = 0
    collecting: list[str] = []
    inside = False

    for line_number, raw_line in enumerate(text.splitlines(), start=1):
        header = re.match(r"\s*STRING\s+(\d+)\s*$", raw_line)
        if header:
            current_key = f"TRIGSTR_{header.group(1)}"
            start_line = line_number
            collecting = []
            inside = False
            continue
        if current_key and raw_line.strip() == "{":
            inside = True
            continue
        if inside and raw_line.strip() == "}":
            value = "\n".join(collecting)
            rows.extend(
                make_records(
                    version=version,
                    lookups=lookups,
                    text=value,
                    source_file=source_file,
                    source_line=start_line,
                    raw_field=current_key,
                    source_kind="wts",
                    notes="WTS 字符串表",
                )
            )
            current_key = ""
            inside = False
            collecting = []
            continue
        if inside:
            collecting.append(raw_line)

    audit = {"encoding": encoding, "status": "scanned", "records": len(rows), "notes": ""}
    return rows, audit


def unescape_jass_string(value: str) -> str:
    value = value.replace(r"\"", '"')
    value = value.replace(r"\\", "\\")
    return value


def script_text_is_relevant(value: str, raw_field: str) -> bool:
    if raw_field.lower() in TOOLTIP_FIELDS or raw_field.startswith("jp:"):
        return True
    return any(keyword in value for keyword in SKILL_KEYWORDS)


def jass_raw_field_and_ability(line: str) -> tuple[str, str]:
    for function_name in (
        "BlzSetAbilityExtendedTooltip",
        "BlzSetAbilityTooltip",
        "BlzSetAbilityResearchExtendedTooltip",
        "BlzSetAbilityResearchTooltip",
    ):
        if function_name in line:
            codes = rawcodes_in_text(line)
            ability_id = next((code for code in codes if code.startswith("A")), "")
            return function_name, ability_id

    if "jp(" in line:
        before_quote = line.split('"', 1)[0]
        field_match = re.search(r",\s*(215|218)\s*,\s*$", before_quote)
        raw_field = f"jp:{field_match.group(1)}" if field_match else "jp"
        codes = rawcodes_in_text(before_quote)
        ability_id = next((code for code in codes if code.startswith("A")), "")
        return raw_field, ability_id

    codes = rawcodes_in_text(line)
    ability_id = next((code for code in codes if code.startswith("A")), "")
    if "Display" in line:
        return "script_display_text", ability_id
    return "script_string", ability_id


def parse_jass_file(path: Path, version: str, raw_dir: Path, lookups: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    text, encoding = read_text_smart(path)
    source_file = path.relative_to(raw_dir).as_posix()
    rows: list[dict[str, Any]] = []

    for line_number, line in enumerate(text.splitlines(), start=1):
        literals = [unescape_jass_string(match.group(1)) for match in JASS_STRING_RE.finditer(line)]
        literals = [literal for literal in literals if has_chinese(compact(literal))]
        if not literals:
            continue
        raw_field, ability_id = jass_raw_field_and_ability(line)
        if not script_text_is_relevant(" ".join(literals), raw_field):
            continue
        joined = "{动态拼接}".join(compact(literal) for literal in literals if compact(literal))
        rows.extend(
            make_records(
                version=version,
                lookups=lookups,
                text=joined,
                source_file=source_file,
                source_line=line_number,
                raw_field=raw_field,
                source_kind="script",
                ability_id=ability_id,
                is_script_generated=True,
                notes="JASS 字符串；未执行脚本，只保留字面文本",
            )
        )
    audit = {"encoding": encoding, "status": "scanned", "records": len(rows), "notes": "仅收录技能相关关键字或技能提示封装文本，跳过玩家名单等无关字符串"}
    return rows, audit


def load_analyze_module() -> Any:
    spec = importlib.util.spec_from_file_location("analyze_w3x_for_text_index", ANALYZE_W3X_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载解析模块: {ANALYZE_W3X_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def parse_w3a_file(path: Path, version: str, raw_dir: Path, lookups: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    try:
        analyzer = load_analyze_module()
        _file_version, original, custom = analyzer.parse_w3u(path.read_bytes())
    except Exception as exc:
        return rows, {"encoding": "binary", "status": "error", "records": 0, "notes": str(exc)}

    source_file = path.relative_to(raw_dir).as_posix()
    for obj in list(original) + list(custom):
        new_id = compact(getattr(obj, "new_id", ""))
        base_id = compact(getattr(obj, "base_id", ""))
        ability_id = new_id if is_rawcode(new_id) else base_id
        if not is_rawcode(ability_id):
            continue
        for mod in getattr(obj, "modifications", []):
            value = compact(getattr(mod, "value", ""))
            if not has_chinese(value):
                continue
            field = compact(getattr(mod, "field", ""))
            level = compact(getattr(mod, "level", ""))
            rows.extend(
                make_records(
                    version=version,
                    lookups=lookups,
                    text=value,
                    source_file=source_file,
                    source_line="",
                    raw_field=field,
                    source_kind="w3a_object_data",
                    ability_id=ability_id,
                    notes=f"war3map.w3a 对象字段；level={level}",
                )
            )
    return rows, {"encoding": "binary", "status": "scanned", "records": len(rows), "notes": "二进制对象数据，无法提供文本行号"}


def parse_generic_text_file(path: Path, version: str, raw_dir: Path, lookups: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    text, encoding = read_text_smart(path)
    source_file = path.relative_to(raw_dir).as_posix()
    source_kind = classify_source_file(path)
    rows: list[dict[str, Any]] = []
    for line_number, line in enumerate(text.splitlines(), start=1):
        clean_line = compact(line)
        if not has_chinese(clean_line):
            continue
        if "=" in line:
            key, value = line.split("=", 1)
            raw_field = key.strip() or "line"
            text_value = value
        else:
            raw_field = "line"
            text_value = line
        rows.extend(
            make_records(
                version=version,
                lookups=lookups,
                text=text_value,
                source_file=source_file,
                source_line=line_number,
                raw_field=raw_field,
                source_kind=source_kind,
                notes="普通文本扫描",
            )
        )
    audit = {"encoding": encoding, "status": "scanned", "records": len(rows), "notes": ""}
    return rows, audit


def collect_rows(version_dir: Path) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], dict[str, Any]]:
    raw_dir = version_dir / "raw"
    version = load_version(version_dir)
    lookups = load_tower_lookup(version_dir)
    rows: list[dict[str, Any]] = []
    audit: dict[str, dict[str, Any]] = {}

    if not raw_dir.exists():
        raise FileNotFoundError(f"未找到 raw 目录: {raw_dir}")

    for path in sorted(raw_dir.iterdir(), key=lambda item: item.name.lower()):
        if not path.is_file():
            continue
        source_file = path.relative_to(raw_dir).as_posix()
        suffix = path.suffix.lower()
        name = path.name.lower()
        try:
            if name == "war3map.j":
                file_rows, info = parse_jass_file(path, version, raw_dir, lookups)
            elif name == "war3map.wts":
                file_rows, info = parse_wts_file(path, version, raw_dir, lookups)
            elif name == "war3map.w3a":
                file_rows, info = parse_w3a_file(path, version, raw_dir, lookups)
            elif suffix == ".slk":
                file_rows, info = parse_slk_file(path, version, raw_dir, lookups)
            elif suffix == ".txt":
                text, _encoding = read_text_smart(path)
                if re.search(r"(?m)^\[[^\]]+\]\s*$", text):
                    file_rows, info = parse_section_text_file(path, version, raw_dir, lookups)
                else:
                    file_rows, info = parse_generic_text_file(path, version, raw_dir, lookups)
            elif suffix in {".w3i", ".mmp"}:
                file_rows, info = parse_generic_text_file(path, version, raw_dir, lookups)
            else:
                file_rows = []
                info = {"encoding": "binary", "status": "skipped", "records": 0, "notes": "非文本/暂不解析的二进制文件"}
        except Exception as exc:
            file_rows = []
            info = {"encoding": "", "status": "error", "records": 0, "notes": str(exc)}
        rows.extend(file_rows)
        info["skill_like_records"] = sum(1 for row in file_rows if is_skill_like(row))
        audit[source_file] = info

    unique_rows: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str, str, str, str]] = set()
    for row in rows:
        key = (
            row["source_file"],
            row["source_line"],
            row["raw_field"],
            row["ability_id"],
            row["tower_id"],
            row["text"],
        )
        if key in seen:
            continue
        seen.add(key)
        unique_rows.append(row)
    return unique_rows, audit, {"version": version, "lookups": lookups}


def compute_missing_tower_texts(rows: list[dict[str, Any]], lookups: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    ability_has_text = {
        row["ability_id"]
        for row in rows
        if row.get("ability_id") and row["text_type"] in {"skill_button", "skill_detail", "skill_learn", "skill_upgrade", "talent_description"}
    }
    tower_to_abilities: dict[str, dict[str, Any]] = {}
    for ability_id, links in lookups["ability_links"].items():
        for link in links:
            tower_id = compact(link.get("tower_id"))
            if not tower_id:
                continue
            bucket = tower_to_abilities.setdefault(
                tower_id,
                {
                    "tower_id": tower_id,
                    "tower_name": compact(link.get("tower_name")) or tower_id,
                    "tower_type": compact(link.get("tower_type")),
                    "ability_ids": [],
                },
            )
            if ability_id not in bucket["ability_ids"]:
                bucket["ability_ids"].append(ability_id)

    missing = {"hero_tower": [], "growth_tower": []}
    for tower in tower_to_abilities.values():
        tower_type = tower.get("tower_type")
        if tower_type not in missing:
            continue
        absent = [ability_id for ability_id in tower["ability_ids"] if ability_id not in ability_has_text]
        if absent:
            missing[tower_type].append(
                {
                    "tower_id": tower["tower_id"],
                    "tower_name": tower["tower_name"],
                    "ability_count": len(tower["ability_ids"]),
                    "missing_count": len(absent),
                    "missing_ability_ids": absent,
                }
            )
    for items in missing.values():
        items.sort(key=lambda item: (-item["missing_count"], item["tower_id"]))
    return missing


def summarize(rows: list[dict[str, Any]], audit: dict[str, dict[str, Any]], context: dict[str, Any]) -> dict[str, Any]:
    lookups = context["lookups"]
    missing = compute_missing_tower_texts(rows, lookups)
    source_counter = Counter(row["source_file"] for row in rows)
    skill_source_counter = Counter(row["source_file"] for row in rows if is_skill_like(row))
    text_type_counter = Counter(row["text_type"] for row in rows)

    return {
        "version": context["version"],
        "total_chinese_texts": len(rows),
        "suspected_skill_descriptions": sum(1 for row in rows if row["text_type"] in SKILL_TEXT_TYPES),
        "linked_ability_rows": sum(1 for row in rows if row.get("ability_id")),
        "linked_hero_tower_rows": sum(1 for row in rows if "hero_tower" in (row.get("tower_type") or "")),
        "linked_growth_tower_rows": sum(1 for row in rows if "growth_tower" in (row.get("tower_type") or "")),
        "unique_ability_ids": sorted({row["ability_id"] for row in rows if row.get("ability_id")}),
        "source_counts": dict(source_counter),
        "skill_source_counts": dict(skill_source_counter),
        "text_type_counts": dict(text_type_counter),
        "true_skill_source_files": [
            file
            for file, count in skill_source_counter.most_common()
            if count > 0 and (file in {"war3map.j", "war3map.w3a"} or file.lower().endswith("abilitystrings.txt"))
        ],
        "tower_or_system_source_files": [
            file
            for file, count in source_counter.most_common()
            if count > 0
            and (
                file.lower().endswith("unitstrings.txt")
                or file.lower().endswith("itemstrings.txt")
                or file.lower() in {"war3map.wts", "war3mapskin.txt", "war3mapmisc.txt"}
            )
        ],
        "missing_hero_towers": missing["hero_tower"],
        "missing_growth_towers": missing["growth_tower"],
        "audit": audit,
    }


def write_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=COLUMNS)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in COLUMNS})


def write_json(path: Path, rows: list[dict[str, Any]], summary: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"summary": summary, "rows": rows}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def markdown_escape_cell(value: Any, limit: int = 120) -> str:
    text = compact(value)
    text = text.replace("|", "\\|")
    if len(text) > limit:
        return text[: limit - 1] + "…"
    return text


def render_index_markdown(rows: list[dict[str, Any]], summary: dict[str, Any]) -> str:
    lines = [
        "# 全地图中文技能描述索引",
        "",
        f"- version: {summary['version']}",
        f"- 中文相关文本记录: {summary['total_chinese_texts']}",
        f"- 疑似技能描述: {summary['suspected_skill_descriptions']}",
        f"- 可关联技能ID: {summary['linked_ability_rows']}",
        f"- 可关联英雄塔: {summary['linked_hero_tower_rows']}",
        f"- 可关联成长塔: {summary['linked_growth_tower_rows']}",
        "",
        "## 文本类型统计",
        "",
        "| 类型 | 数量 |",
        "| --- | ---: |",
    ]
    for text_type, count in sorted(summary["text_type_counts"].items(), key=lambda item: (-item[1], item[0])):
        lines.append(f"| {text_type} | {count} |")

    lines.extend(["", "## 疑似技能描述样例", "", "| 技能ID | 塔ID | 类型 | 来源 | 行号 | 文本 |", "| --- | --- | --- | --- | ---: | --- |"])
    skill_rows = [row for row in rows if row["text_type"] in SKILL_TEXT_TYPES]
    for row in skill_rows[:120]:
        lines.append(
            "| "
            + " | ".join(
                [
                    markdown_escape_cell(row["ability_id"], 32),
                    markdown_escape_cell(row["tower_id"], 50),
                    markdown_escape_cell(row["text_type"], 32),
                    markdown_escape_cell(row["source_file"], 50),
                    markdown_escape_cell(row["source_line"], 12),
                    markdown_escape_cell(row["text"], 160),
                ]
            )
            + " |"
        )
    if len(skill_rows) > 120:
        lines.append(f"\n> 仅展示前 120 条，完整数据见 CSV/JSON。")
    return "\n".join(lines) + "\n"


def render_audit_markdown(summary: dict[str, Any]) -> str:
    lines = [
        "# 文本来源审计",
        "",
        "## 总览",
        "",
        f"- 中文相关文本记录: {summary['total_chinese_texts']}",
        f"- 疑似技能描述: {summary['suspected_skill_descriptions']}",
        f"- 可关联技能ID记录: {summary['linked_ability_rows']}",
        f"- 可关联英雄塔记录: {summary['linked_hero_tower_rows']}",
        f"- 可关联成长塔记录: {summary['linked_growth_tower_rows']}",
        "",
        "## 真正的技能描述来源",
        "",
    ]
    true_sources = summary["true_skill_source_files"]
    if true_sources:
        for file in true_sources:
            lines.append(f"- {file}: {summary['skill_source_counts'].get(file, 0)} 条疑似技能文字")
    else:
        lines.append("- 未找到明确技能描述来源。")

    lines.extend(["", "## 塔说明或系统说明来源", ""])
    system_sources = summary["tower_or_system_source_files"]
    if system_sources:
        for file in system_sources:
            lines.append(f"- {file}: {summary['source_counts'].get(file, 0)} 条中文文本")
    else:
        lines.append("- 未找到塔说明或系统说明来源。")

    lines.extend(["", "## 文件扫描明细", "", "| 文件 | 状态 | 编码/格式 | 中文记录 | 疑似技能 | 备注 |", "| --- | --- | --- | ---: | ---: | --- |"])
    for file, info in sorted(summary["audit"].items()):
        lines.append(
            "| "
            + " | ".join(
                [
                    markdown_escape_cell(file, 60),
                    markdown_escape_cell(info.get("status", ""), 18),
                    markdown_escape_cell(info.get("encoding", ""), 28),
                    str(info.get("records", 0)),
                    str(info.get("skill_like_records", 0)),
                    markdown_escape_cell(info.get("notes", ""), 120),
                ]
            )
            + " |"
        )

    lines.extend(["", "## 英雄塔缺少完整中文技能描述", ""])
    if summary["missing_hero_towers"]:
        lines.extend(["| 塔ID | 塔名 | 技能数 | 缺少数 | 缺少技能ID |", "| --- | --- | ---: | ---: | --- |"])
        for item in summary["missing_hero_towers"]:
            lines.append(
                f"| {item['tower_id']} | {markdown_escape_cell(item['tower_name'], 60)} | {item['ability_count']} | {item['missing_count']} | {', '.join(item['missing_ability_ids'])} |"
            )
    else:
        lines.append("- 当前粗关联口径下未发现缺口。")

    lines.extend(["", "## 成长塔缺少完整中文技能描述", ""])
    if summary["missing_growth_towers"]:
        lines.extend(["| 塔ID | 塔名 | 技能数 | 缺少数 | 缺少技能ID |", "| --- | --- | ---: | ---: | --- |"])
        for item in summary["missing_growth_towers"]:
            lines.append(
                f"| {item['tower_id']} | {markdown_escape_cell(item['tower_name'], 60)} | {item['ability_count']} | {item['missing_count']} | {', '.join(item['missing_ability_ids'])} |"
            )
    else:
        lines.append("- 当前粗关联口径下未发现缺口。")
    return "\n".join(lines) + "\n"


def has_skill_keyword_text(text: str) -> bool:
    return any(keyword in text for keyword in SKILL_KEYWORDS)


def indexed_rows_by_file_line(rows: list[dict[str, Any]]) -> dict[tuple[str, str], list[dict[str, Any]]]:
    indexed: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        indexed[(compact(row.get("source_file")), compact(row.get("source_line")))].append(row)
    return indexed


def raw_text_unit_is_covered(unit: dict[str, Any], line_rows: list[dict[str, Any]]) -> bool:
    if not line_rows:
        return False
    if unit.get("source_file") == "war3map.j":
        return True
    unit_text = compact(unit.get("text"))
    for row in line_rows:
        indexed_text = compact(row.get("text"))
        if not indexed_text:
            continue
        if unit_text in indexed_text or indexed_text in unit_text:
            return True
        if len(unit_text) > 16 and unit_text[:16] in indexed_text:
            return True
    return False


def extract_wts_units(path: Path, raw_dir: Path) -> tuple[list[dict[str, Any]], str]:
    text, encoding = read_text_smart(path)
    source_file = path.relative_to(raw_dir).as_posix()
    units: list[dict[str, Any]] = []
    current_key = ""
    start_line = 0
    collecting: list[str] = []
    inside = False

    for line_number, raw_line in enumerate(text.splitlines(), start=1):
        header = re.match(r"\s*STRING\s+(\d+)\s*$", raw_line)
        if header:
            current_key = f"TRIGSTR_{header.group(1)}"
            start_line = line_number
            collecting = []
            inside = False
            continue
        if current_key and raw_line.strip() == "{":
            inside = True
            continue
        if inside and raw_line.strip() == "}":
            value = compact("\n".join(collecting))
            if has_chinese(value):
                units.append(
                    {
                        "source_file": source_file,
                        "source_line": str(start_line),
                        "raw_field": current_key,
                        "text": value,
                    }
                )
            current_key = ""
            start_line = 0
            collecting = []
            inside = False
            continue
        if inside:
            collecting.append(raw_line)
    return units, encoding


def extract_raw_text_units(path: Path, raw_dir: Path) -> tuple[list[dict[str, Any]], str, str]:
    source_file = path.relative_to(raw_dir).as_posix()
    name = path.name.lower()
    suffix = path.suffix.lower()
    if suffix not in {".txt", ".slk", ".j", ".wts", ".w3i", ".mmp"}:
        return [], "binary", "skipped_binary"
    if name == "war3map.wts":
        units, encoding = extract_wts_units(path, raw_dir)
        return units, encoding, "scanned"

    text, encoding = read_text_smart(path)
    units: list[dict[str, Any]] = []
    for line_number, line in enumerate(text.splitlines(), start=1):
        if name == "war3map.j":
            raw_field, _ability_id = jass_raw_field_and_ability(line)
            values = [unescape_jass_string(match.group(1)) for match in JASS_STRING_RE.finditer(line)]
        elif "=" in line:
            raw_field, value = line.split("=", 1)
            values = [value]
            raw_field = compact(raw_field) or "line"
        else:
            raw_field = "line"
            values = [line]
        for value in values:
            clean_value = compact(value)
            if not has_chinese(clean_value):
                continue
            units.append(
                {
                    "source_file": source_file,
                    "source_line": str(line_number),
                    "raw_field": raw_field,
                    "text": clean_value,
                }
            )
    return units, encoding, "scanned"


def build_raw_text_coverage(version_dir: Path, rows: list[dict[str, Any]]) -> dict[str, Any]:
    raw_dir = version_dir / "raw"
    indexed = indexed_rows_by_file_line(rows)
    candidates: list[dict[str, Any]] = []
    file_summary: dict[str, dict[str, Any]] = {}

    for path in sorted(raw_dir.iterdir(), key=lambda item: item.name.lower()):
        if not path.is_file():
            continue
        units, encoding, status = extract_raw_text_units(path, raw_dir)
        source_file = path.relative_to(raw_dir).as_posix()
        missing_count = 0
        possible_skill_missing = 0
        for unit in units:
            line_rows = indexed.get((unit["source_file"], unit["source_line"]), [])
            if raw_text_unit_is_covered(unit, line_rows):
                continue
            has_keyword = has_skill_keyword_text(unit["text"])
            reason = "possible_skill_text_missing" if has_keyword else "raw_chinese_text_not_indexed"
            notes = "独立扫描发现中文文本未进入索引，需人工判断是否应该入库"
            if unit["source_file"] == "war3map.j" and not has_keyword:
                reason = "jass_chinese_string_filtered_non_skill"
                notes = "脚本中文字符串不含技能关键词，当前按系统/界面文字过滤"
            if reason == "possible_skill_text_missing":
                possible_skill_missing += 1
            missing_count += 1
            candidates.append(
                {
                    "source_file": unit["source_file"],
                    "source_line": unit["source_line"],
                    "raw_field": unit["raw_field"],
                    "text": unit["text"],
                    "reason": reason,
                    "has_skill_keyword": str(has_keyword).lower(),
                    "indexed_rows_on_line": str(len(line_rows)),
                    "notes": notes,
                }
            )
        file_summary[source_file] = {
            "status": status,
            "encoding": encoding,
            "raw_chinese_units": len(units),
            "coverage_candidates": missing_count,
            "possible_skill_text_missing": possible_skill_missing,
        }

    return {
        "raw_chinese_units": sum(item["raw_chinese_units"] for item in file_summary.values()),
        "coverage_candidates": len(candidates),
        "possible_skill_text_missing": sum(item["possible_skill_text_missing"] for item in file_summary.values()),
        "file_summary": file_summary,
        "candidates": candidates,
    }


def write_coverage_csv(path: Path, candidates: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=COVERAGE_COLUMNS)
        writer.writeheader()
        for row in candidates:
            writer.writerow({key: row.get(key, "") for key in COVERAGE_COLUMNS})


def render_coverage_audit(coverage: dict[str, Any]) -> str:
    lines = [
        "# 原始文本覆盖审计",
        "",
        "说明：这里独立重扫 raw 目录，用来检查中文索引是否漏掉可能的技能文字；这里列出的过滤项不是最终证据。",
        "",
        f"- 独立扫描中文文本单元: {coverage['raw_chinese_units']}",
        f"- 未进入中文索引的候选: {coverage['coverage_candidates']}",
        f"- 疑似技能文字遗漏: {coverage['possible_skill_text_missing']}",
        "",
        "## 文件覆盖统计",
        "",
        "| 文件 | 状态 | 编码/格式 | 独立中文单元 | 未入索引候选 | 疑似技能遗漏 |",
        "| --- | --- | --- | ---: | ---: | ---: |",
    ]
    for source_file, info in sorted(coverage["file_summary"].items()):
        lines.append(
            "| "
            + " | ".join(
                [
                    markdown_escape_cell(source_file, 60),
                    markdown_escape_cell(info.get("status", ""), 18),
                    markdown_escape_cell(info.get("encoding", ""), 24),
                    str(info.get("raw_chinese_units", 0)),
                    str(info.get("coverage_candidates", 0)),
                    str(info.get("possible_skill_text_missing", 0)),
                ]
            )
            + " |"
        )

    lines.extend(
        [
            "",
            "## 结论口径",
            "",
            "- `possible_skill_text_missing` 大于 0 时，才表示第一层可能漏了技能文字。",
            "- `jass_chinese_string_filtered_non_skill` 多数是模式、排行、积分、玩家提示等脚本界面文字。",
            "- 二进制文件不做乱码式猜测扫描，避免把图片或地图二进制误判成中文。",
        ]
    )
    return "\n".join(lines) + "\n"


def build_text_index(version_dir: Path = DEFAULT_VERSION_DIR) -> dict[str, Any]:
    rows, audit, context = collect_rows(version_dir)
    summary = summarize(rows, audit, context)
    coverage = build_raw_text_coverage(version_dir, rows)
    summary["raw_text_coverage"] = {
        "raw_chinese_units": coverage["raw_chinese_units"],
        "coverage_candidates": coverage["coverage_candidates"],
        "possible_skill_text_missing": coverage["possible_skill_text_missing"],
    }
    return {"rows": rows, "summary": summary}


def generate_text_index(version_dir: Path = DEFAULT_VERSION_DIR) -> dict[str, Any]:
    result = build_text_index(version_dir)
    rows = result["rows"]
    summary = result["summary"]
    output_dir = version_dir / "text_index"
    output_dir.mkdir(parents=True, exist_ok=True)

    write_csv(output_dir / "chinese_skill_text_index.csv", rows)
    write_json(output_dir / "chinese_skill_text_index.json", rows, summary)
    (output_dir / "chinese_skill_text_index.md").write_text(render_index_markdown(rows, summary), encoding="utf-8-sig")
    (output_dir / "text_source_audit.md").write_text(render_audit_markdown(summary), encoding="utf-8-sig")
    coverage = build_raw_text_coverage(version_dir, rows)
    write_coverage_csv(output_dir / "raw_text_coverage_candidates.csv", coverage["candidates"])
    (output_dir / "raw_text_coverage_audit.md").write_text(render_coverage_audit(coverage), encoding="utf-8-sig")
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="扫描 raw 目录，生成中文技能描述索引。")
    parser.add_argument("--version-dir", default=str(DEFAULT_VERSION_DIR), help="版本目录，默认 data/current")
    args = parser.parse_args(argv)

    summary = generate_text_index(Path(args.version_dir))
    print(f"中文相关文本: {summary['total_chinese_texts']}")
    print(f"疑似技能描述: {summary['suspected_skill_descriptions']}")
    print(f"可关联技能ID: {summary['linked_ability_rows']}")
    print(f"可关联英雄塔: {summary['linked_hero_tower_rows']}")
    print(f"可关联成长塔: {summary['linked_growth_tower_rows']}")
    print(f"输出目录: {Path(args.version_dir) / 'text_index'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
