#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""为 war3map.j 建立轻量脚本索引。

这个模块不判断某个机制一定属于哪个塔，只把函数、rawcode、伤害行、
召唤行和天赋数组先结构化，供后续塔机制提取器使用。
"""

from __future__ import annotations

import json
import re
from pathlib import Path
import sys
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from coverage_ledger import observed, diagnostic, LedgerWriteError
from typing import Any


FUNCTION_RE = re.compile(r"^\s*function\s+([A-Za-z0-9_]+)\s+takes\b")
END_FUNCTION_RE = re.compile(r"^\s*endfunction\b")
INT_LITERAL_RE = re.compile(r"\$([0-9A-Fa-f]{8})")
TALENT_REF_RE = re.compile(r"\b[A-Za-z][A-Za-z0-9]?\[\d+\]")
ATTACK_TYPE_RE = re.compile(r"\bATTACK_TYPE_[A-Z_]+\b")
DAMAGE_TYPE_RE = re.compile(r"\bDAMAGE_TYPE_[A-Z_]+\b")

ABILITY_LINE_MARKERS = (
    "UnitAddAbility",
    "SetUnitAbilityLevel",
    "GetSpellAbilityId",
    "GetUnitAbilityLevel",
    "SpellAbility",
)
SUMMON_LINE_MARKERS = (
    "CreateNUnitsAtLoc",
    "CreateUnit",
    "CreateNUnitsAtLocFacingLocBJ",
)
DAMAGE_LINE_MARKERS = (
    "UnitDamage",
    "DamagePoint",
    "DamageTarget",
)
STATE_LINE_MARKERS = (
    "SetUnitState",
    "GetUnitState",
)


def compact(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value).replace("\x00", "")).strip()


def rawcode_from_int_literal(literal: str) -> str:
    """把 JASS 里的 $41305730 还原为 A0W0。"""
    text = literal.strip().lstrip("$")
    if len(text) != 8:
        return ""
    try:
        raw = bytes.fromhex(text).decode("latin1")
    except Exception:
        return ""
    if len(raw) != 4:
        return ""
    if any(ord(char) < 32 or ord(char) > 126 for char in raw):
        return ""
    return raw


def rawcodes_in_line(line: str) -> list[str]:
    result: list[str] = []
    for match in INT_LITERAL_RE.finditer(line):
        rawcode = rawcode_from_int_literal(match.group(0))
        if rawcode and rawcode not in result:
            result.append(rawcode)
    return result


def classify_rawcode(rawcode: str) -> str:
    if not rawcode:
        return "unknown"
    first = rawcode[0]
    if first == "A":
        return "ability"
    if first == "B":
        return "buff"
    if first == "R":
        return "upgrade"
    if first == "I":
        return "item"
    if first in "HhNnOouUeE":
        return "unit"
    return "unknown"


def line_has_any(line: str, markers: tuple[str, ...]) -> bool:
    return any(marker in line for marker in markers)


def script_path_from_raw_dir(raw_dir: Path) -> Path:
    return raw_dir / "war3map.j"


def parse_functions(lines: list[str]) -> list[dict[str, Any]]:
    functions: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for line_number, line in enumerate(lines, start=1):
        match = FUNCTION_RE.match(line)
        if match:
            current = {
                "name": match.group(1),
                "start_line": line_number,
                "end_line": line_number,
                "lines": [],
            }
        if current is not None:
            current["lines"].append({"line": line_number, "text": line.rstrip("\n")})
            current["end_line"] = line_number
        if current is not None and END_FUNCTION_RE.match(line):
            functions.append(current)
            current = None
    if current is not None:
        functions.append(current)
    return functions


def summarize_function(function: dict[str, Any]) -> dict[str, Any]:
    rawcodes: list[str] = []
    ability_ids: list[str] = []
    unit_ids: list[str] = []
    item_ids: list[str] = []
    upgrade_ids: list[str] = []
    talent_refs: list[str] = []
    attack_types: list[str] = []
    damage_types: list[str] = []
    ability_lines: list[dict[str, Any]] = []
    summon_lines: list[dict[str, Any]] = []
    damage_lines: list[dict[str, Any]] = []
    state_lines: list[dict[str, Any]] = []
    tooltip_lines: list[dict[str, Any]] = []
    rawcode_lines: list[dict[str, Any]] = []

    for item in function["lines"]:
        line_number = item["line"]
        line = compact(item["text"])
        line_rawcodes = rawcodes_in_line(line)
        if line_rawcodes:
            rawcode_lines.append({"line": line_number, "text": line, "rawcodes": line_rawcodes})
        for rawcode in line_rawcodes:
            if rawcode not in rawcodes:
                rawcodes.append(rawcode)
            kind = classify_rawcode(rawcode)
            if kind == "ability" and rawcode not in ability_ids:
                ability_ids.append(rawcode)
            elif kind == "unit" and rawcode not in unit_ids:
                unit_ids.append(rawcode)
            elif kind == "item" and rawcode not in item_ids:
                item_ids.append(rawcode)
            elif kind == "upgrade" and rawcode not in upgrade_ids:
                upgrade_ids.append(rawcode)

        for ref in TALENT_REF_RE.findall(line):
            if ref not in talent_refs:
                talent_refs.append(ref)
        for attack_type in ATTACK_TYPE_RE.findall(line):
            if attack_type not in attack_types:
                attack_types.append(attack_type)
        for damage_type in DAMAGE_TYPE_RE.findall(line):
            if damage_type not in damage_types:
                damage_types.append(damage_type)

        evidence = {"line": line_number, "text": line}
        if line_has_any(line, ABILITY_LINE_MARKERS):
            ability_lines.append(evidence)
        if line_has_any(line, SUMMON_LINE_MARKERS):
            summon_lines.append(evidence)
        if line_has_any(line, DAMAGE_LINE_MARKERS):
            damage_lines.append(evidence)
        if line_has_any(line, STATE_LINE_MARKERS):
            state_lines.append(evidence)
        if any(rawcode in line for rawcode in line_rawcodes) and '"' in line and any(ord(ch) > 127 for ch in line):
            tooltip_lines.append(evidence)

    return {
        "name": function["name"],
        "start_line": function["start_line"],
        "end_line": function["end_line"],
        "rawcodes": rawcodes,
        "ability_ids": ability_ids,
        "unit_ids": unit_ids,
        "item_ids": item_ids,
        "upgrade_ids": upgrade_ids,
        "talent_refs": talent_refs,
        "attack_types": attack_types,
        "damage_types": damage_types,
        "ability_lines": ability_lines,
        "summon_lines": summon_lines,
        "damage_lines": damage_lines,
        "state_lines": state_lines,
        "tooltip_lines": tooltip_lines,
        "rawcode_lines": rawcode_lines,
    }


def build_rawcode_refs(functions: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    refs: dict[str, list[dict[str, Any]]] = {}
    for function in functions:
        for item in function.get("ability_lines", []) + function.get("summon_lines", []) + function.get("damage_lines", []) + function.get("state_lines", []) + function.get("tooltip_lines", []):
            for rawcode in rawcodes_in_line(item["text"]):
                refs.setdefault(rawcode, []).append(
                    {
                        "function": function["name"],
                        "line": item["line"],
                        "text": item["text"],
                        "kind": classify_rawcode(rawcode),
                    }
                )
    return refs


def build_script_index(raw_dir: Path) -> dict[str, Any]:
    path = script_path_from_raw_dir(raw_dir)
    if not path.exists():
        diagnostic("script_index", "not_attempted", path, reason="input_missing")
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines() if path.exists() else []
    functions = [summarize_function(function) for function in parse_functions(lines)]
    return {
        "source_file": "war3map.j",
        "function_count": len(functions),
        "functions": functions,
        "rawcode_refs": build_rawcode_refs(functions),
    }


def write_script_index(raw_dir: Path, output_path: Path) -> dict[str, Any]:
    index = build_script_index(raw_dir)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    return index


def main() -> int:
    import argparse

    parser = argparse.ArgumentParser(description="为 war3map.j 生成脚本索引")
    parser.add_argument("raw_dir", type=Path)
    parser.add_argument("--out", type=Path, default=Path("script_index.json"))
    args = parser.parse_args()
    index = write_script_index(args.raw_dir, args.out)
    print(f"函数数量: {index['function_count']}")
    print(f"输出: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
