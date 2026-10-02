#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""建立第一层：原始证据层。

本脚本只整理证据，不生成玩家说明，不解释技能效果。
每条记录必须保留来源文件、行号、原始字段、原始值、塔ID、技能ID和核对状态。
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
import sys
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from coverage_ledger import observed, diagnostic, LedgerWriteError
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_VERSION_DIR = ROOT / "data" / "current"


EVIDENCE_COLUMNS = [
    "evidence_id",
    "version",
    "evidence_type",
    "evidence_group",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "source_table",
    "source_file",
    "source_line",
    "raw_field",
    "raw_value",
    "raw_context",
    "is_game_tooltip",
    "is_script_generated",
    "confidence",
    "needs_manual_review",
    "notes",
    "has_source_file",
    "has_source_line",
    "has_tower_id",
    "has_ability_id",
    "is_direct_game_text",
    "is_formula_source",
    "is_binding_only",
    "review_priority",
]


def compact(value: Any) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\x00", "").replace("\r", " ").replace("\n", " ")
    return " ".join(text.strip().split())


def read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        diagnostic("evidence_csv_input", "not_attempted", path, reason="input_missing")
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return [dict(row) for row in csv.DictReader(handle)]


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str] = EVIDENCE_COLUMNS) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            writer.writerow({column: row.get(column, "") for column in columns})


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8-sig")


def load_version(version_dir: Path) -> str:
    path = version_dir / "version_info.json"
    if not path.exists():
        return version_dir.name
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except LedgerWriteError:
        raise
    except Exception as exc:
        diagnostic("evidence_version", "parse_failed", path, error=exc)
        return version_dir.name
    return compact(data.get("version")) or version_dir.name


def as_bool_text(value: Any) -> str:
    text = compact(value).lower()
    if text in {"1", "true", "yes", "y", "是"}:
        return "true"
    return "false"


def next_id(prefix: str, index: int) -> str:
    return f"{prefix}-{index:06d}"


def safe_segment(value: str, fallback: str = "unknown") -> str:
    text = compact(value) or fallback
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", text)
    text = re.sub(r"\s+", "_", text)
    text = re.sub(r"_+", "_", text).strip("._ ")
    return (text or fallback)[:80]


def split_values(value: Any) -> list[str]:
    result: list[str] = []
    for item in compact(value).split(";"):
        item = item.strip()
        if item and item not in result:
            result.append(item)
    return result


def bool_text(condition: bool) -> str:
    return "true" if condition else "false"


def review_priority(row: dict[str, Any]) -> int:
    """数字越小越优先核对。只按证据完整度排序，不判断技能效果。"""
    if row.get("needs_manual_review") != "true":
        return 90
    score = 50
    if row.get("has_tower_id") == "true":
        score -= 12
    if row.get("has_ability_id") == "true":
        score -= 12
    if row.get("has_source_line") == "true":
        score -= 8
    if row.get("is_direct_game_text") == "true":
        score -= 8
    if row.get("is_formula_source") == "true":
        score -= 6
    if row.get("tower_type") in {"hero_tower", "growth_tower"}:
        score -= 4
    return max(score, 1)


def enrich_quality_flags(row: dict[str, Any]) -> dict[str, Any]:
    enriched = dict(row)
    evidence_type = compact(enriched.get("evidence_type"))
    is_game_tooltip = enriched.get("is_game_tooltip") == "true"
    is_script_generated = enriched.get("is_script_generated") == "true"
    enriched["has_source_file"] = bool_text(bool(compact(enriched.get("source_file"))))
    enriched["has_source_line"] = bool_text(bool(compact(enriched.get("source_line"))))
    enriched["has_tower_id"] = bool_text(bool(compact(enriched.get("tower_id"))))
    enriched["has_ability_id"] = bool_text(bool(compact(enriched.get("ability_id"))))
    enriched["is_direct_game_text"] = bool_text(evidence_type == "skill_text" and is_game_tooltip and not is_script_generated)
    enriched["is_formula_source"] = bool_text(evidence_type == "damage_formula")
    enriched["is_binding_only"] = bool_text(evidence_type == "tower_skill_binding")
    enriched["review_priority"] = str(review_priority(enriched))
    return enriched


def enrich_outputs(outputs: dict[str, list[dict[str, Any]]]) -> dict[str, list[dict[str, Any]]]:
    return {key: [enrich_quality_flags(row) for row in rows] for key, rows in outputs.items()}


def text_evidence_rows(version_dir: Path, version: str) -> list[dict[str, Any]]:
    source_path = version_dir / "text_index" / "chinese_skill_text_index.csv"
    result: list[dict[str, Any]] = []
    for index, row in enumerate(read_csv_rows(source_path), start=1):
        result.append(
            {
                "evidence_id": next_id("TXT", index),
                "version": row.get("version") or version,
                "evidence_type": "skill_text",
                "evidence_group": compact(row.get("text_type")),
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": compact(row.get("ability_id")),
                "ability_name": compact(row.get("ability_name")),
                "source_table": "text_index/chinese_skill_text_index.csv",
                "source_file": compact(row.get("source_file")),
                "source_line": compact(row.get("source_line")),
                "raw_field": compact(row.get("raw_field")),
                "raw_value": compact(row.get("text")),
                "raw_context": compact(row.get("text_type")),
                "is_game_tooltip": as_bool_text(row.get("is_game_tooltip")),
                "is_script_generated": as_bool_text(row.get("is_script_generated")),
                "confidence": compact(row.get("confidence")),
                "needs_manual_review": as_bool_text(row.get("needs_manual_review")),
                "notes": compact(row.get("notes")),
            }
        )
    return result


def script_ref_evidence_rows(version_dir: Path, version: str, start_index: int = 1) -> list[dict[str, Any]]:
    source_path = version_dir / "tables" / "tower_script_refs.csv"
    result: list[dict[str, Any]] = []
    for offset, row in enumerate(read_csv_rows(source_path), start=start_index):
        result.append(
            {
                "evidence_id": next_id("SCR", offset),
                "version": row.get("version") or version,
                "evidence_type": "script_ref",
                "evidence_group": compact(row.get("reason")),
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": "",
                "ability_name": "",
                "source_table": "tables/tower_script_refs.csv",
                "source_file": compact(row.get("source_file")) or "war3map.j",
                "source_line": compact(row.get("source_line")),
                "raw_field": compact(row.get("function")),
                "raw_value": compact(row.get("evidence")),
                "raw_context": f"function={compact(row.get('function'))}; reason={compact(row.get('reason'))}",
                "is_game_tooltip": "false",
                "is_script_generated": "true",
                "confidence": compact(row.get("confidence")) or "medium",
                "needs_manual_review": as_bool_text(row.get("needs_manual_review") or "true"),
                "notes": "脚本引用证据，只表示命中塔ID/技能ID，不解释效果",
            }
        )
    return result


def damage_formula_evidence_rows(version_dir: Path, version: str, start_index: int = 1) -> list[dict[str, Any]]:
    source_path = version_dir / "tables" / "tower_damage_formulas.csv"
    result: list[dict[str, Any]] = []
    for offset, row in enumerate(read_csv_rows(source_path), start=start_index):
        context_parts = [
            f"attack_type={compact(row.get('attack_type'))}",
            f"damage_type={compact(row.get('damage_type'))}",
            f"talent_refs={compact(row.get('talent_refs'))}",
        ]
        result.append(
            {
                "evidence_id": next_id("SCR", offset),
                "version": row.get("version") or version,
                "evidence_type": "damage_formula",
                "evidence_group": "script_damage_or_value",
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": compact(row.get("ability_id")),
                "ability_name": "",
                "source_table": "tables/tower_damage_formulas.csv",
                "source_file": compact(row.get("source_file")) or "war3map.j",
                "source_line": compact(row.get("source_line")),
                "raw_field": "formula_text",
                "raw_value": compact(row.get("formula_text") or row.get("evidence")),
                "raw_context": "; ".join(context_parts),
                "is_game_tooltip": "false",
                "is_script_generated": "true",
                "confidence": compact(row.get("confidence")) or "medium",
                "needs_manual_review": as_bool_text(row.get("needs_manual_review") or "true"),
                "notes": "脚本公式证据，只保存原始公式，不翻译为玩家描述",
            }
        )
    return result


def script_evidence_rows(version_dir: Path, version: str) -> list[dict[str, Any]]:
    refs = script_ref_evidence_rows(version_dir, version, 1)
    formulas = damage_formula_evidence_rows(version_dir, version, len(refs) + 1)
    return refs + formulas


def raw_field_evidence_rows(version_dir: Path, version: str) -> list[dict[str, Any]]:
    source_path = version_dir / "tables" / "tower_skill_raw.csv"
    result: list[dict[str, Any]] = []
    for index, row in enumerate(read_csv_rows(source_path), start=1):
        result.append(
            {
                "evidence_id": next_id("RAW", index),
                "version": row.get("version") or version,
                "evidence_type": "raw_field",
                "evidence_group": "ability_or_unit_raw_field",
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": compact(row.get("ability_id")),
                "ability_name": compact(row.get("ability_name")),
                "source_table": "tables/tower_skill_raw.csv",
                "source_file": compact(row.get("source_file")),
                "source_line": compact(row.get("source_line")),
                "raw_field": compact(row.get("raw_field")),
                "raw_value": compact(row.get("raw_value")),
                "raw_context": f"level={compact(row.get('level'))}",
                "is_game_tooltip": "false",
                "is_script_generated": "false" if "war3map.j" not in compact(row.get("source_file")) else "true",
                "confidence": compact(row.get("confidence")) or "medium",
                "needs_manual_review": "true",
                "notes": "原始字段证据，不判断玩家含义",
            }
        )
    return result


def binding_evidence_rows(version_dir: Path, version: str) -> list[dict[str, Any]]:
    source_path = version_dir / "tables" / "tower_skill_bindings.csv"
    result: list[dict[str, Any]] = []
    for index, row in enumerate(read_csv_rows(source_path), start=1):
        result.append(
            {
                "evidence_id": next_id("BND", index),
                "version": row.get("version") or version,
                "evidence_type": "tower_skill_binding",
                "evidence_group": "tower_to_ability",
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": compact(row.get("ability_id")),
                "ability_name": compact(row.get("ability_name")),
                "source_table": "tables/tower_skill_bindings.csv",
                "source_file": compact(row.get("bind_source")),
                "source_line": "",
                "raw_field": "ability_id",
                "raw_value": compact(row.get("ability_id")),
                "raw_context": f"bind_source={compact(row.get('bind_source'))}",
                "is_game_tooltip": "false",
                "is_script_generated": "false",
                "confidence": compact(row.get("confidence")) or "medium",
                "needs_manual_review": as_bool_text(row.get("needs_manual_review") or "true"),
                "notes": "塔和技能ID的当前自动绑定证据，后续需校正真实玩家技能",
            }
        )
    return result


def summarize(version: str, outputs: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
    all_rows = [row for rows in outputs.values() for row in rows]
    source_files = Counter(row.get("source_file", "") for row in all_rows if row.get("source_file"))
    missing_line_count = sum(1 for row in all_rows if not compact(row.get("source_line")))
    manual_review_count = sum(1 for row in all_rows if row.get("needs_manual_review") == "true")
    return {
        "version": version,
        "scope": "第一层原始证据层；只保存证据，不生成玩家说明，不推导技能效果",
        "skill_text_evidence_rows": len(outputs["skill_text"]),
        "script_evidence_rows": len(outputs["script"]),
        "raw_field_evidence_rows": len(outputs["raw_field"]),
        "tower_binding_evidence_rows": len(outputs["binding"]),
        "total_evidence_rows": len(all_rows),
        "all_evidence_rows": len(all_rows),
        "manual_review_rows": manual_review_count,
        "missing_source_line_rows": missing_line_count,
        "top_source_files": dict(source_files.most_common(20)),
        "output_files": {
            "all": ["all_evidence.csv", "all_evidence.json"],
            "skill_text": ["skill_text_evidence.csv", "skill_text_evidence.json"],
            "script": ["script_evidence.csv", "script_evidence.json"],
            "raw_field": ["raw_field_evidence.csv", "raw_field_evidence.json"],
            "binding": ["tower_binding_evidence.csv", "tower_binding_evidence.json"],
        },
    }


def render_audit(summary: dict[str, Any], outputs: dict[str, list[dict[str, Any]]]) -> str:
    lines = [
        "# 原始证据层审计",
        "",
        f"- version: {summary['version']}",
        f"- 范围: {summary['scope']}",
        f"- 证据总数: {summary['total_evidence_rows']}",
        f"- 需要人工核对: {summary['manual_review_rows']}",
        f"- 缺少文本行号: {summary['missing_source_line_rows']}",
        "",
        "## 分表数量",
        "",
        f"- 中文文本证据: {summary['skill_text_evidence_rows']}",
        f"- 脚本证据: {summary['script_evidence_rows']}",
        f"- 原始字段证据: {summary['raw_field_evidence_rows']}",
        f"- 塔/技能绑定证据: {summary['tower_binding_evidence_rows']}",
        "",
        "## 重要说明",
        "",
        "- 这里不生成玩家说明。",
        "- 这里不把脚本公式翻译成确定效果。",
        "- `needs_manual_review=true` 表示后续事实层必须逐条核对。",
        "- `source_line` 为空通常是 SLK/二进制/自动绑定来源没有文本行号。",
        "",
        "## 来源文件 Top 20",
        "",
        "| 来源文件 | 证据数 |",
        "| --- | ---: |",
    ]
    for source_file, count in summary["top_source_files"].items():
        lines.append(f"| {source_file} | {count} |")

    lines.extend(["", "## 每张表前 5 条抽样", ""])
    for key, rows in outputs.items():
        lines.extend([f"### {key}", "", "| evidence_id | 塔ID | 技能ID | 来源 | 行号 | 原始字段 | 原始值 |", "| --- | --- | --- | --- | ---: | --- | --- |"])
        for row in rows[:5]:
            raw_value = compact(row.get("raw_value"))
            if len(raw_value) > 80:
                raw_value = raw_value[:79] + "…"
            lines.append(
                f"| {row.get('evidence_id')} | {row.get('tower_id')} | {row.get('ability_id')} | {row.get('source_file')} | {row.get('source_line')} | {row.get('raw_field')} | {raw_value.replace('|', '\\|')} |"
            )
        lines.append("")
    return "\n".join(lines) + "\n"


def sort_for_review(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        rows,
        key=lambda row: (
            int(row.get("review_priority") or 99),
            compact(row.get("tower_type")),
            compact(row.get("tower_id")),
            compact(row.get("ability_id")),
            compact(row.get("source_file")),
            int(row.get("source_line") or 999999999) if str(row.get("source_line") or "").isdigit() else 999999999,
            compact(row.get("evidence_id")),
        ),
    )


def write_review_queues(output_dir: Path, all_rows: list[dict[str, Any]]) -> dict[str, int]:
    review_rows = sort_for_review([row for row in all_rows if row.get("needs_manual_review") == "true"])
    hero_rows = [row for row in review_rows if "hero_tower" in compact(row.get("tower_type"))]
    growth_rows = [row for row in review_rows if "growth_tower" in compact(row.get("tower_type"))]
    write_csv(output_dir / "review_queue.csv", review_rows)
    write_csv(output_dir / "hero_tower_evidence_queue.csv", hero_rows)
    write_csv(output_dir / "growth_tower_evidence_queue.csv", growth_rows)
    return {
        "review_queue_rows": len(review_rows),
        "hero_tower_evidence_queue_rows": len(hero_rows),
        "growth_tower_evidence_queue_rows": len(growth_rows),
    }


def write_split_indexes(output_dir: Path, all_rows: list[dict[str, Any]]) -> dict[str, int]:
    by_tower: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_tower_name: dict[str, str] = {}
    by_ability: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for row in all_rows:
        tower_ids = split_values(row.get("tower_id"))
        tower_names = split_values(row.get("tower_name"))
        for index, tower_id in enumerate(tower_ids):
            by_tower[tower_id].append(row)
            if tower_id not in by_tower_name:
                by_tower_name[tower_id] = tower_names[index] if index < len(tower_names) else tower_id
        for ability_id in split_values(row.get("ability_id")):
            by_ability[ability_id].append(row)

    tower_dir = output_dir / "by_tower"
    ability_dir = output_dir / "by_ability"
    tower_dir.mkdir(parents=True, exist_ok=True)
    ability_dir.mkdir(parents=True, exist_ok=True)
    for tower_id, rows in sorted(by_tower.items()):
        filename = f"{safe_segment(tower_id)}_{safe_segment(by_tower_name.get(tower_id, tower_id))}.csv"
        write_csv(tower_dir / filename, sort_for_review(rows))
    for ability_id, rows in sorted(by_ability.items()):
        write_csv(ability_dir / f"{safe_segment(ability_id)}.csv", sort_for_review(rows))

    return {"by_tower_files": len(by_tower), "by_ability_files": len(by_ability)}


def duplicate_report_rows(all_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[tuple[str, str, str, str, str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in all_rows:
        key = (
            compact(row.get("evidence_type")),
            compact(row.get("tower_id")),
            compact(row.get("ability_id")),
            compact(row.get("source_file")),
            compact(row.get("source_line")),
            compact(row.get("raw_field")),
            compact(row.get("raw_value")),
        )
        buckets[key].append(row)

    rows: list[dict[str, Any]] = []
    for index, (key, values) in enumerate(sorted(buckets.items(), key=lambda item: len(item[1]), reverse=True), start=1):
        if len(values) <= 1:
            continue
        rows.append(
            {
                "duplicate_id": f"DUP-{index:06d}",
                "count": str(len(values)),
                "evidence_type": key[0],
                "tower_id": key[1],
                "ability_id": key[2],
                "source_file": key[3],
                "source_line": key[4],
                "raw_field": key[5],
                "raw_value": key[6],
                "evidence_ids": ";".join(row["evidence_id"] for row in values[:50]),
                "notes": "完全相同证据重复出现；第一层保留原记录，供后续判断是否合并",
            }
        )
    return rows


def write_duplicate_report(output_dir: Path, all_rows: list[dict[str, Any]]) -> int:
    rows = duplicate_report_rows(all_rows)
    columns = [
        "duplicate_id",
        "count",
        "evidence_type",
        "tower_id",
        "ability_id",
        "source_file",
        "source_line",
        "raw_field",
        "raw_value",
        "evidence_ids",
        "notes",
    ]
    write_csv(output_dir / "duplicate_evidence_report.csv", rows, columns)
    write_json(output_dir / "duplicate_evidence_report.json", rows)
    return len(rows)


def gap_summary(all_rows: list[dict[str, Any]]) -> dict[str, Any]:
    tower_no_ability = [row for row in all_rows if row.get("has_tower_id") == "true" and row.get("has_ability_id") == "false"]
    ability_no_tower = [row for row in all_rows if row.get("has_ability_id") == "true" and row.get("has_tower_id") == "false"]
    formula_tower_no_ability = [
        row
        for row in all_rows
        if row.get("evidence_type") == "damage_formula" and row.get("has_tower_id") == "true" and row.get("has_ability_id") == "false"
    ]
    common_binding = [
        row
        for row in all_rows
        if row.get("evidence_type") == "tower_skill_binding" and row.get("ability_id") in {"A04B", "A04D"}
    ]
    missing_line = [row for row in all_rows if row.get("has_source_line") == "false"]
    return {
        "tower_id_without_ability_id": tower_no_ability,
        "ability_id_without_tower_id": ability_no_tower,
        "script_formula_tower_without_ability": formula_tower_no_ability,
        "common_a04b_a04d_bindings": common_binding,
        "missing_source_line": missing_line,
    }


def render_gap_report(all_rows: list[dict[str, Any]]) -> str:
    gaps = gap_summary(all_rows)
    lines = [
        "# 第一层证据缺口报告",
        "",
        "说明：这里不判断对错，只列出进入第二层前必须人工注意的证据缺口。",
        "",
    ]
    titles = {
        "tower_id_without_ability_id": "有塔ID但没有技能ID",
        "ability_id_without_tower_id": "有技能ID但没有塔ID",
        "script_formula_tower_without_ability": "脚本公式有塔ID但没技能ID",
        "common_a04b_a04d_bindings": "疑似通用技能绑定 A04B/A04D",
        "missing_source_line": "缺少文本行号",
    }
    for key, title in titles.items():
        rows = gaps[key]
        lines.extend([f"## {title}", "", f"- 数量: {len(rows)}", "", "| evidence_id | 塔ID | 技能ID | 来源 | 行号 | 原始字段 | 原始值 |", "| --- | --- | --- | --- | ---: | --- | --- |"])
        for row in rows[:30]:
            raw_value = compact(row.get("raw_value"))
            if len(raw_value) > 90:
                raw_value = raw_value[:89] + "…"
            lines.append(
                f"| {row.get('evidence_id')} | {row.get('tower_id')} | {row.get('ability_id')} | {row.get('source_file')} | {row.get('source_line')} | {row.get('raw_field')} | {raw_value.replace('|', '\\|')} |"
            )
        if len(rows) > 30:
            lines.append("")
            lines.append("> 只展示前 30 条，完整明细见 all_evidence.csv。")
        lines.append("")
    return "\n".join(lines)


def render_fields_doc() -> str:
    fields = [
        ("evidence_id", "证据编号。TXT/SCR/RAW/BND 开头，方便逐条核对。"),
        ("evidence_type", "证据类型：中文文本、脚本引用、脚本公式、原始字段、塔技能绑定。"),
        ("evidence_group", "证据细分类，只用于筛选，不代表最终结论。"),
        ("tower_id / tower_name / tower_type", "当前能关联到的塔信息；为空表示暂未关联。"),
        ("ability_id / ability_name", "当前能关联到的技能信息；为空表示暂未关联。"),
        ("source_table", "这条证据来自哪个中间表。"),
        ("source_file / source_line", "原始来源文件和行号；SLK、w3a、自动绑定可能没有行号。"),
        ("raw_field / raw_value / raw_context", "原始字段、原始值、上下文；不能直接当玩家说明。"),
        ("is_game_tooltip", "是否来自游戏内提示类字段。"),
        ("is_script_generated", "是否来自脚本生成/脚本命中。"),
        ("confidence", "自动提取可信度，不等于最终事实可信度。"),
        ("needs_manual_review", "是否需要人工核对。"),
        ("has_source_file / has_source_line", "质量标记：是否有来源文件/行号。"),
        ("has_tower_id / has_ability_id", "质量标记：是否能关联塔ID/技能ID。"),
        ("is_direct_game_text", "质量标记：直接游戏提示文本，且不是脚本动态生成。"),
        ("is_formula_source", "质量标记：脚本公式证据。"),
        ("is_binding_only", "质量标记：只有绑定关系，不说明技能效果。"),
        ("review_priority", "核对排序用，数字越小越优先；不是结论。"),
    ]
    lines = [
        "# 证据字段说明",
        "",
        "第一层只保存来源和原始值，不负责把证据解释成玩家说明。",
        "",
        "| 字段 | 说明 |",
        "| --- | --- |",
    ]
    for field, description in fields:
        lines.append(f"| {field} | {description} |")
    return "\n".join(lines) + "\n"


def generate_raw_evidence_layer(version_dir: Path = DEFAULT_VERSION_DIR) -> dict[str, Any]:
    version = load_version(version_dir)
    outputs = enrich_outputs({
        "skill_text": text_evidence_rows(version_dir, version),
        "script": script_evidence_rows(version_dir, version),
        "raw_field": raw_field_evidence_rows(version_dir, version),
        "binding": binding_evidence_rows(version_dir, version),
    })
    output_dir = version_dir / "tower_database" / "evidence"
    output_dir.mkdir(parents=True, exist_ok=True)

    file_map = {
        "skill_text": "skill_text_evidence",
        "script": "script_evidence",
        "raw_field": "raw_field_evidence",
        "binding": "tower_binding_evidence",
    }
    for key, stem in file_map.items():
        write_csv(output_dir / f"{stem}.csv", outputs[key])
        write_json(output_dir / f"{stem}.json", outputs[key])

    all_rows = [row for rows in outputs.values() for row in rows]
    summary = summarize(version, outputs)
    write_csv(output_dir / "all_evidence.csv", all_rows)
    write_json(output_dir / "all_evidence.json", all_rows)
    summary.update(write_review_queues(output_dir, all_rows))
    summary.update(write_split_indexes(output_dir, all_rows))
    summary["duplicate_groups"] = write_duplicate_report(output_dir, all_rows)
    (output_dir / "evidence_gap_report.md").write_text(render_gap_report(all_rows), encoding="utf-8-sig")
    (output_dir / "evidence_fields.md").write_text(render_fields_doc(), encoding="utf-8-sig")
    write_json(output_dir / "evidence_manifest.json", summary)
    (output_dir / "evidence_audit.md").write_text(render_audit(summary, outputs), encoding="utf-8-sig")
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="生成第一层原始证据层。")
    parser.add_argument("--version-dir", default=str(DEFAULT_VERSION_DIR), help="版本目录，默认 data/current")
    args = parser.parse_args(argv)
    summary = generate_raw_evidence_layer(Path(args.version_dir))
    print(f"证据总数: {summary['total_evidence_rows']}")
    print(f"中文文本证据: {summary['skill_text_evidence_rows']}")
    print(f"脚本证据: {summary['script_evidence_rows']}")
    print(f"原始字段证据: {summary['raw_field_evidence_rows']}")
    print(f"塔/技能绑定证据: {summary['tower_binding_evidence_rows']}")
    print(f"输出目录: {Path(args.version_dir) / 'tower_database' / 'evidence'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
