from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import analyze_w3x as analyzer  # noqa: E402


ORIGINAL_TOWERS = (
    ("群攻塔", "h004"),
    ("毒塔", "h00N"),
    ("混乱塔", "h01O"),
    ("破坏塔", "h01P"),
    ("箭塔", "n019"),
    ("闪电塔", "n01C"),
    ("通灵塔", "n01D"),
    ("牛头塔", "n02B"),
)

SOURCE_FIELDS = (
    "weapsOn",
    "atkType1",
    "atkType2",
    "dmgplus1",
    "dmgplus2",
    "dice1",
    "dice2",
    "sides1",
    "sides2",
    "cool1",
    "cool2",
    "rangeN1",
    "rangeN2",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="审计原始塔的1级和满级攻击数据")
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--output-prefix", type=Path, required=True)
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_name(value: str) -> str:
    return analyzer.strip_war3_color(value).strip()


def parse_slk_source_lines(path: Path) -> dict[str, dict[str, int]]:
    headers: dict[int, str] = {}
    rows: dict[int, dict[str, int]] = {}
    values: dict[int, dict[str, str]] = {}
    last_x: int | None = None
    last_y: int | None = None

    for line_number, raw_line in enumerate(
        path.read_text(encoding="utf-8", errors="replace").splitlines(), start=1
    ):
        if not raw_line.startswith("C;"):
            continue
        x: int | None = None
        y: int | None = None
        value: str | None = None
        for part in raw_line.split(";")[1:]:
            if part.startswith("X"):
                x = int(part[1:])
                last_x = x
            elif part.startswith("Y"):
                y = int(part[1:])
            elif part.startswith("K"):
                value = analyzer.parse_slk_value(part[1:])
        if x is None:
            x = last_x
        if x is None or value is None:
            continue
        if y is None:
            y = last_y
        else:
            last_y = y
        if y is None:
            continue
        if y == 1:
            headers[x] = value
            continue
        field = headers.get(x, str(x))
        rows.setdefault(y, {})[field] = line_number
        values.setdefault(y, {})[field] = value

    by_id: dict[str, dict[str, int]] = {}
    for row_number, row_values in values.items():
        unit_id = row_values.get("unitWeapID", "")
        if unit_id:
            by_id[unit_id] = rows[row_number]
    return by_id


def parse_txt_source_lines(path: Path) -> dict[str, dict[str, int]]:
    result: dict[str, dict[str, int]] = {}
    current = ""
    for line_number, raw_line in enumerate(
        path.read_text(encoding="utf-8", errors="replace").splitlines(), start=1
    ):
        line = raw_line.strip()
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            result.setdefault(current, {})["section"] = line_number
        elif current and "=" in line:
            field = line.split("=", 1)[0]
            result.setdefault(current, {})[field] = line_number
    return result


def enabled_slots(weapon: dict[str, str]) -> list[int]:
    raw_value = weapon.get("weapsOn", "")
    if raw_value == "":
        raise ValueError("地图未标明攻击栏启用状态")
    mask = int(float(raw_value))
    return [slot for slot, bit in ((1, 1), (2, 2)) if mask & bit]


def max_form_id(base_id: str, strings: dict[str, dict[str, str]]) -> str:
    queue = [base_id]
    seen: set[str] = set()
    leaves: list[str] = []
    while queue:
        unit_id = queue.pop(0)
        if unit_id in seen:
            continue
        seen.add(unit_id)
        upgrades = [
            item.strip()
            for item in strings.get(unit_id, {}).get("Upgrade", "").split(",")
            if item.strip()
        ]
        if unit_id != base_id and not upgrades:
            leaves.append(unit_id)
        queue.extend(upgrades)
    if len(leaves) != 1:
        raise ValueError(f"{base_id} 未找到唯一满级形态: {leaves}")
    return leaves[0]


def attack_record(
    *,
    tower_name: str,
    level_label: str,
    unit_id: str,
    weapon: dict[str, str],
    weapon_lines: dict[str, dict[str, int]],
    strings: dict[str, dict[str, str]],
    string_lines: dict[str, dict[str, int]],
    metadata: dict[str, Any],
) -> dict[str, Any]:
    slots = enabled_slots(weapon)
    if len(slots) != 1:
        raise ValueError(f"{tower_name}{level_label} 启用攻击栏数量不是1: {slots}")
    slot = slots[0]
    damage = analyzer.calc_damage_range_for_slot(weapon, slot)
    if not damage or "-" not in damage:
        raise ValueError(f"{tower_name}{level_label} 攻击力无法换算: {damage!r}")
    attack_min, attack_max = (int(part) for part in damage.split("-", 1))
    field_names = (
        "weapsOn",
        f"dmgplus{slot}",
        f"dice{slot}",
        f"sides{slot}",
        f"atkType{slot}",
        f"cool{slot}",
        f"rangeN{slot}",
    )
    line_map = weapon_lines.get(unit_id, {})
    source_lines = {
        field: line_map.get(field)
        for field in field_names
        if line_map.get(field) is not None
    }
    raw_name = strings.get(unit_id, {}).get("Name", "")
    return {
        "classification": "原始塔",
        "tower_name": tower_name,
        "level": level_label,
        "unit_id": unit_id,
        "unit_name": clean_name(raw_name) or f"{tower_name}{level_label}",
        "enabled_weapon_slot": slot,
        "attack_min": attack_min,
        "attack_max": attack_max,
        "attack": str(attack_min)
        if attack_min == attack_max
        else f"{attack_min}-{attack_max}",
        "attack_type": analyzer.attack_type_text(weapon, slot),
        "attack_interval": analyzer.to_int_text(weapon.get(f"cool{slot}", "")),
        "range": analyzer.to_int_text(weapon.get(f"rangeN{slot}", "")),
        "source": {
            "source_file": "Units__UnitWeapons.slk",
            "source_lines": source_lines,
            "name_source_file": "Units__CampaignUnitStrings.txt",
            "name_source_line": string_lines.get(unit_id, {}).get("Name"),
        },
        "map_id": metadata["mapId"],
        "map_sha256": metadata["mapSha256"],
        "map_source_file": metadata["sourceFile"],
        "audit_status": "PASS",
        "needs_manual_review": False,
    }


def detect_profile_mismatches(
    artifacts: Path, records: list[dict[str, Any]]
) -> list[dict[str, str]]:
    def canonical_attack(value: str) -> str:
        parts = value.split("-", 1)
        if len(parts) == 2 and parts[0] == parts[1]:
            return parts[0]
        return value

    mismatches: list[dict[str, str]] = []
    by_tower_level = {(row["tower_name"], row["level"]): row for row in records}
    for tower_name, base_id in ORIGINAL_TOWERS:
        module_path = artifacts / "tower_database" / "growth_towers" / f"{base_id}.json"
        module = load_json(module_path)
        existing = module.get("tower", {}).get("actual_fields", {})
        expected = by_tower_level[(tower_name, "1级")]
        checks = {
            "攻击力": (existing.get("unit.attack", ""), expected["attack"]),
            "攻击类型": (existing.get("unit.attack_type", ""), expected["attack_type"]),
            "攻击间隔": (
                existing.get("unit.attack_interval", ""),
                expected["attack_interval"],
            ),
            "攻击范围": (existing.get("unit.attack_range", ""), expected["range"]),
        }
        for field, (old_value, expected_value) in checks.items():
            old_text = str(old_value)
            expected_text = str(expected_value)
            if field == "攻击力":
                old_text = canonical_attack(old_text)
                expected_text = canonical_attack(expected_text)
            if old_value and old_text != expected_text:
                mismatches.append(
                    {
                        "tower_name": tower_name,
                        "level": "1级",
                        "field": field,
                        "existing_profile_value": str(old_value),
                        "raw_enabled_weapon_value": str(expected_value),
                        "reason": "旧档案未按 weapsOn 过滤未启用的第二攻击栏",
                    }
                )
    return mismatches


def write_csv(path: Path, records: list[dict[str, Any]]) -> None:
    columns = (
        "classification",
        "tower_name",
        "level",
        "unit_id",
        "attack_min",
        "attack_max",
        "attack",
        "attack_type",
        "attack_interval",
        "range",
        "enabled_weapon_slot",
        "map_source_file",
        "map_sha256",
        "audit_status",
        "needs_manual_review",
        "source_file",
        "source_lines",
    )
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        for record in records:
            writer.writerow(
                {
                    **{key: record.get(key, "") for key in columns},
                    "source_file": record["source"]["source_file"],
                    "source_lines": json.dumps(
                        record["source"]["source_lines"], ensure_ascii=False
                    ),
                }
            )


def write_markdown(
    path: Path,
    metadata: dict[str, Any],
    records: list[dict[str, Any]],
    mismatches: list[dict[str, str]],
) -> None:
    rows_by_tower: dict[str, dict[str, dict[str, Any]]] = {}
    for record in records:
        rows_by_tower.setdefault(record["tower_name"], {})[record["level"]] = record

    lines = [
        "# 原始塔基础攻击数据审计",
        "",
        f"- 审计地图：{metadata['sourceFile']}",
        f"- 地图 SHA-256：{metadata['mapSha256']}",
        f"- 地图解析时间：{metadata['parsedAt']}",
        "- 统计范围：8座原始塔，每座仅保留1级和满级",
        "- 数据定义：只记录地图单位数据中实际启用的攻击栏",
        "",
        "## 统计结果",
        "",
        "| 原始塔 | 1级攻击力 | 1级攻击类型 | 1级间隔 | 1级范围 | 满级攻击力 | 满级攻击类型 | 满级间隔 | 满级范围 |",
        "| --- | ---: | --- | ---: | ---: | ---: | --- | ---: | ---: |",
    ]
    for tower_name, _ in ORIGINAL_TOWERS:
        level_one = rows_by_tower[tower_name]["1级"]
        maximum = rows_by_tower[tower_name]["满级"]
        lines.append(
            "| {tower} | {l1_attack} | {l1_type} | {l1_interval}秒 | {l1_range} | "
            "{max_attack} | {max_type} | {max_interval}秒 | {max_range} |".format(
                tower=tower_name,
                l1_attack=level_one["attack"],
                l1_type=level_one["attack_type"],
                l1_interval=level_one["attack_interval"],
                l1_range=level_one["range"],
                max_attack=maximum["attack"],
                max_type=maximum["attack_type"],
                max_interval=maximum["attack_interval"],
                max_range=maximum["range"],
            )
        )

    lines.extend(
        [
            "",
            "## 完整性",
            "",
            f"- 原始塔：{len(rows_by_tower)}/8",
            f"- 1级记录：{sum(row['level'] == '1级' for row in records)}/8",
            f"- 满级记录：{sum(row['level'] == '满级' for row in records)}/8",
            f"- 关键字段完整：{sum(all(str(row[key]).strip() for key in ('attack', 'attack_type', 'attack_interval', 'range')) for row in records)}/16",
            f"- 需要人工确认：{sum(bool(row['needs_manual_review']) for row in records)}",
            "",
            "## 旧档案异常",
            "",
            "当前独立塔档案曾同时收录“显示的攻击栏”和“实际启用的攻击栏”，导致三座塔的1级基础攻击取错。本报告已按地图中的攻击栏启用标记重新计算，未修改软件数据或页面。",
            "",
            "| 塔 | 字段 | 旧档案值 | 地图实际启用攻击栏 |",
            "| --- | --- | --- | --- |",
        ]
    )
    for mismatch in mismatches:
        lines.append(
            f"| {mismatch['tower_name']} | {mismatch['field']} | "
            f"{mismatch['existing_profile_value']} | {mismatch['raw_enabled_weapon_value']} |"
        )

    lines.extend(
        [
            "",
            "## 数据来源",
            "",
            "- 攻击力、攻击类型、攻击间隔、攻击范围与攻击栏启用状态：`Units__UnitWeapons.slk`",
            "- 1级到满级的形态关系与名称：`Units__CampaignUnitStrings.txt`",
            "- 逐字段行号与原始值保存在同名 JSON 审计文件中。",
            "",
        ]
    )
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    args = parse_args()
    artifacts = args.artifacts.resolve()
    output_prefix = args.output_prefix.resolve()
    output_prefix.parent.mkdir(parents=True, exist_ok=True)

    metadata = load_json(artifacts / "manifest.json")
    if metadata.get("status") != "ready":
        raise ValueError(f"地图解析状态不是 ready: {metadata.get('status')}")

    raw = artifacts / "raw"
    weapon_path = raw / "Units__UnitWeapons.slk"
    strings_path = raw / "Units__CampaignUnitStrings.txt"
    weapons = analyzer.parse_slk(weapon_path)
    strings = analyzer.parse_txt_sections(strings_path)
    weapon_lines = parse_slk_source_lines(weapon_path)
    string_lines = parse_txt_source_lines(strings_path)

    records: list[dict[str, Any]] = []
    tower_links: list[dict[str, Any]] = []
    for tower_name, base_id in ORIGINAL_TOWERS:
        if base_id not in weapons:
            raise ValueError(f"未找到1级形态: {tower_name} {base_id}")
        maximum_id = max_form_id(base_id, strings)
        if maximum_id not in weapons:
            raise ValueError(f"未找到满级形态: {tower_name} {maximum_id}")
        tower_links.append(
            {
                "tower_name": tower_name,
                "level_one_unit_id": base_id,
                "maximum_unit_id": maximum_id,
                "upgrade_source": {
                    "source_file": "Units__CampaignUnitStrings.txt",
                    "source_line": string_lines.get(base_id, {}).get("Upgrade"),
                },
            }
        )
        records.append(
            attack_record(
                tower_name=tower_name,
                level_label="1级",
                unit_id=base_id,
                weapon=weapons[base_id],
                weapon_lines=weapon_lines,
                strings=strings,
                string_lines=string_lines,
                metadata=metadata,
            )
        )
        records.append(
            attack_record(
                tower_name=tower_name,
                level_label="满级",
                unit_id=maximum_id,
                weapon=weapons[maximum_id],
                weapon_lines=weapon_lines,
                strings=strings,
                string_lines=string_lines,
                metadata=metadata,
            )
        )

    mismatches = detect_profile_mismatches(artifacts, records)
    document = {
        "schema_version": 1,
        "audit_type": "original_tower_level_one_and_maximum_attack_data",
        "classification": "原始塔",
        "map": {
            key: metadata[key]
            for key in ("mapId", "mapSha256", "sourceFile", "parsedAt", "parserVersion")
        },
        "scope": {
            "tower_count": len(ORIGINAL_TOWERS),
            "record_count": len(records),
            "fields": ["攻击力", "攻击类型", "攻击间隔", "攻击范围"],
            "levels": ["1级", "满级"],
        },
        "tower_links": tower_links,
        "records": records,
        "existing_profile_mismatches": mismatches,
        "summary": {
            "pass": sum(row["audit_status"] == "PASS" for row in records),
            "warning": 0,
            "fail": 0,
            "manual_review": sum(bool(row["needs_manual_review"]) for row in records),
            "existing_profile_mismatch_count": len(mismatches),
        },
    }

    json_path = output_prefix.with_suffix(".json")
    csv_path = output_prefix.with_suffix(".csv")
    md_path = output_prefix.with_suffix(".md")
    json_path.write_text(
        json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    write_csv(csv_path, records)
    write_markdown(md_path, metadata, records, mismatches)
    print(
        json.dumps(
            {
                "tower_count": len(ORIGINAL_TOWERS),
                "record_count": len(records),
                "mismatch_count": len(mismatches),
                "json": str(json_path),
                "csv": str(csv_path),
                "markdown": str(md_path),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
