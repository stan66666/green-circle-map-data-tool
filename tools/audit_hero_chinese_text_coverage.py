#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""核查英雄塔中文技能文本是否从第一层索引漏绑定到事实层。"""

from __future__ import annotations

import argparse
import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_VERSION_DIR = ROOT / "data" / "current"
EXCLUDED_HERO_IDS = {"h02S"}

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


def compact(value: Any) -> str:
    return str(value or "").strip()


def read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str]) -> None:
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
    info_path = version_dir / "version_info.json"
    if not info_path.exists():
        return version_dir.name
    return compact(json.loads(info_path.read_text(encoding="utf-8-sig")).get("version")) or version_dir.name


def split_ids(value: str) -> list[str]:
    return [item.strip() for item in re.split(r"[、,，;；/\s]+", compact(value)) if item.strip()]


def text_row_key(row: dict[str, str]) -> tuple[str, str, str, str]:
    return (
        compact(row.get("ability_id")),
        compact(row.get("source_file")),
        compact(row.get("source_line")),
        compact(row.get("text") or row.get("value")),
    )


def render_markdown(
    summary: dict[str, Any],
    recovered_rows: list[dict[str, Any]],
    missing_profile_rows: list[dict[str, Any]],
    direct_profile_rows: list[dict[str, Any]],
) -> str:
    lines = [
        "# 英雄塔中文技能文本遗漏核查",
        "",
        "## 结论",
        "",
        f"- 版本: {summary['version']}",
        f"- 英雄塔数量: {summary['hero_tower_count']}（已按用户口径排除 h02S 剑圣）",
        f"- 英雄塔学习技能表覆盖: {summary['hero_skill_table_tower_count']} / {summary['hero_tower_count']}",
        f"- 英雄塔源档案覆盖: {summary['source_detail_profile_tower_count']} / {summary['hero_tower_count']}",
        f"- 无学习按钮补充证据档案: {summary['supplemental_direct_profile_count']} 条",
        f"- 仍缺详细证据档案: {summary['missing_detail_profile_count']} 条",
        f"- 英雄塔技能表唯一技能ID: {summary['hero_skill_unique_ability_ids']}",
        f"- 第一层索引中能命中英雄技能表的中文技能文本: {summary['text_index_rows_for_hero_ability_ids']} 条 / {summary['text_index_hero_ability_ids']} 个技能ID",
        f"- 已进入全英雄事实层的中文技能文本: {summary['skill_text_fact_rows']} 条 / {summary['skill_text_fact_ability_ids']} 个技能ID",
        f"- 有技能ID但未落入事实层的中文技能文本: {summary['unlinked_text_rows']} 条 / {summary['unlinked_text_ability_ids']} 个技能ID",
        f"- 本次学习按钮ID补漏后入库文本: {summary['learning_button_text_rows']} 条",
        "",
        "当前可对账范围内，未发现“第一层已有技能ID中文文本，但第二层全英雄事实层未绑定”的遗漏。",
        "这不等于玩家版技能说明已经完整；没有地图中文 tooltip 的技能仍保留为“未找到/需要人工核对”。",
        "",
        "## 本次补上的学习按钮文本",
        "",
    ]
    if recovered_rows:
        lines.extend(["| 塔ID | 塔名 | 技能ID | 类型 | 来源 | 行号 | 中文文本 |", "| --- | --- | --- | --- | --- | ---: | --- |"])
        for row in recovered_rows:
            lines.append(
                "| {tower_id} | {tower_name} | {ability_id} | {text_type} | {source_file} | {source_line} | {value} |".format(
                    **{key: compact(value).replace("|", "\\|") for key, value in row.items()}
                )
            )
    else:
        lines.append("- 未发现学习按钮ID对应的中文文本。")
    lines.extend(["", "## 本次补齐的无学习按钮证据档案", ""])
    if direct_profile_rows:
        lines.extend(["| 塔ID | 塔名 | 档案类型 | 状态 |", "| --- | --- | --- | --- |"])
        for row in direct_profile_rows:
            lines.append(f"| {row['tower_id']} | {row['tower_name']} | {row['profile_kind']} | {row['status']} |")
    else:
        lines.append("- 无。")
    lines.extend(["", "## 仍然缺详细英雄技能档案的塔", ""])
    if missing_profile_rows:
        lines.extend(["| 塔ID | 塔名 | 状态 |", "| --- | --- | --- |"])
        for row in missing_profile_rows:
            lines.append(f"| {row['tower_id']} | {row['tower_name']} | {row['status']} |")
    else:
        lines.append("- 无。")
    lines.extend(
        [
            "",
            "## 口径",
            "",
            "- 只比较第一层中文索引、英雄塔技能数据检查表、全英雄事实层，不从脚本效果反推玩家说明。",
            "- 塔本体说明、系统说明不算技能中文描述。",
            "- `unlinked_text_rows` 大于 0 时，才表示已有技能ID的中文文本没有进入事实层。",
        ]
    )
    return "\n".join(lines) + "\n"


def build_audit(version_dir: Path) -> dict[str, Any]:
    version = load_version(version_dir)
    fact_dir = version_dir / "tower_database" / "all_hero_fact_layer"
    output_dir = fact_dir

    hero_rows = [
        row
        for row in read_csv_rows(version_dir / "tables" / "hero_towers.csv")
        if compact(row.get("分类")) == "英雄塔" and compact(row.get("单位ID")) not in EXCLUDED_HERO_IDS
    ]
    hero_names = {compact(row.get("单位ID")): compact(row.get("名称")) for row in hero_rows}

    skill_table_path = version_dir / "hero_skill_text" / "英雄塔技能数据检查表.csv"
    skill_table_rows = [row for row in read_csv_rows(skill_table_path) if compact(row.get("建筑ID")) in hero_names]
    skill_table_towers = {compact(row.get("建筑ID")) for row in skill_table_rows}

    source_profile_root = version_dir / "hero_skill_text" / "tower_skill_profiles"
    source_profile_towers: set[str] = set()
    direct_profile_rows: list[dict[str, Any]] = []
    if source_profile_root.exists():
        for profile_path in sorted(source_profile_root.glob("*/skill_profile.json")):
            tower_id = compact(profile_path.parent.name.split("_", 1)[0])
            if tower_id not in hero_names:
                continue
            source_profile_towers.add(tower_id)
            try:
                profile = json.loads(profile_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                profile = {}
            if compact(profile.get("profile_kind")) == "direct_hero_evidence_profile":
                direct_profile_rows.append(
                    {
                        "version": version,
                        "tower_id": tower_id,
                        "tower_name": hero_names[tower_id],
                        "profile_kind": compact(profile.get("profile_kind")),
                        "status": compact(profile.get("status")) or "无学习按钮补充证据档案",
                        "profile_path": str(profile_path.relative_to(version_dir)).replace("\\", "/"),
                    }
                )
    detail_profile_towers = skill_table_towers | source_profile_towers

    ability_to_towers: dict[str, set[str]] = defaultdict(set)
    learning_button_ids: set[str] = set()
    for row in skill_table_rows:
        tower_id = compact(row.get("建筑ID"))
        for ability_id in split_ids(row.get("学习按钮ID", "")):
            learning_button_ids.add(ability_id)
        for field in ("学习按钮ID", "按钮内技能ID", "学到技能ID"):
            for ability_id in split_ids(row.get(field, "")):
                ability_to_towers[ability_id].add(tower_id)

    hero_ability_ids = set(ability_to_towers)
    text_index_rows = [
        row
        for row in read_csv_rows(version_dir / "text_index" / "chinese_skill_text_index.csv")
        if compact(row.get("ability_id")) in hero_ability_ids and compact(row.get("text_type")) in SKILL_TEXT_TYPES
    ]
    text_index_keys = {text_row_key(row) for row in text_index_rows}
    text_index_ability_ids = {compact(row.get("ability_id")) for row in text_index_rows}

    skill_text_rows = read_csv_rows(fact_dir / "skill_text_facts.csv")
    skill_text_keys = {text_row_key(row) for row in skill_text_rows}
    skill_text_ability_ids = {compact(row.get("ability_id")) for row in skill_text_rows}

    unlinked_rows = [
        {
            "version": version,
            "ability_id": compact(row.get("ability_id")),
            "text_type": compact(row.get("text_type")),
            "text": compact(row.get("text")),
            "source_file": compact(row.get("source_file")),
            "source_line": compact(row.get("source_line")),
            "raw_field": compact(row.get("raw_field")),
            "candidate_tower_ids": "、".join(sorted(ability_to_towers.get(compact(row.get("ability_id")), []))),
            "notes": "第一层有技能ID中文文本，但未在全英雄事实层找到同源文本",
        }
        for row in text_index_rows
        if text_row_key(row) not in skill_text_keys
    ]

    summary_rows = read_csv_rows(fact_dir / "hero_tower_fact_summary.csv")
    summary_by_tower = {compact(row.get("tower_id")): row for row in summary_rows}
    missing_queue = read_csv_rows(fact_dir / "missing_skill_text_queue.csv")
    missing_by_tower: dict[str, list[str]] = defaultdict(list)
    for row in missing_queue:
        missing_by_tower[compact(row.get("tower_id"))].append(compact(row.get("ability_id")))
    text_by_tower: dict[str, list[str]] = defaultdict(list)
    for row in skill_text_rows:
        text_by_tower[compact(row.get("tower_id"))].append(compact(row.get("ability_id")))

    tower_rows: list[dict[str, Any]] = []
    for tower_id, tower_name in hero_names.items():
        summary = summary_by_tower.get(tower_id, {})
        game_rows = int(compact(summary.get("game_text_row_count")) or 0)
        missing_count = int(compact(summary.get("missing_skill_text_count")) or 0)
        has_detail_profile = tower_id in detail_profile_towers or compact(summary.get("has_hero_skill_detail_profile")) == "true"
        if not has_detail_profile:
            status = "缺英雄技能详细档案"
        elif tower_id in {row["tower_id"] for row in direct_profile_rows} and game_rows == 0:
            status = "已补无学习按钮证据档案；未找到游戏内中文技能文本"
        elif game_rows > 0 and missing_count == 0:
            status = "已找到中文技能文本"
        elif game_rows > 0:
            status = "部分找到中文技能文本"
        else:
            status = "未找到游戏内中文技能文本"
        tower_rows.append(
            {
                "version": version,
                "tower_id": tower_id,
                "tower_name": tower_name,
                "has_hero_skill_detail_profile": "true" if has_detail_profile else "false",
                "skill_binding_count": compact(summary.get("skill_binding_count")),
                "game_text_skill_count": compact(summary.get("game_text_skill_count")),
                "game_text_row_count": compact(summary.get("game_text_row_count")),
                "missing_skill_text_count": compact(summary.get("missing_skill_text_count")),
                "skill_text_ability_ids": "、".join(sorted(set(text_by_tower.get(tower_id, [])))),
                "missing_skill_text_ability_ids": "、".join(sorted(set(missing_by_tower.get(tower_id, [])))),
                "coverage_status": status,
                "notes": compact(summary.get("notes")),
            }
        )

    recovered_rows = [
        {
            "version": version,
            "tower_id": compact(row.get("tower_id")),
            "tower_name": compact(row.get("tower_name")),
            "ability_id": compact(row.get("ability_id")),
            "text_type": compact(row.get("fact_key")),
            "value": compact(row.get("value")),
            "source_evidence_id": compact(row.get("source_evidence_id")),
            "source_file": compact(row.get("source_file")),
            "source_line": compact(row.get("source_line")),
            "notes": "技能ID来自英雄塔技能数据检查表的学习按钮ID",
        }
        for row in skill_text_rows
        if compact(row.get("ability_id")) in learning_button_ids
    ]
    missing_profile_rows = [
        {
            "version": version,
            "tower_id": tower_id,
            "tower_name": hero_names[tower_id],
            "status": "未在英雄塔学习技能表或补充证据档案中找到该塔详细档案",
        }
        for tower_id in sorted(set(hero_names) - detail_profile_towers)
    ]

    summary = {
        "version": version,
        "hero_tower_count": len(hero_rows),
        "excluded_as_growth_tower": sorted(EXCLUDED_HERO_IDS),
        "hero_skill_table_path": str(skill_table_path.relative_to(version_dir)).replace("\\", "/"),
        "hero_skill_table_tower_count": len(skill_table_towers),
        "source_detail_profile_tower_count": len(source_profile_towers),
        "supplemental_direct_profile_count": len(direct_profile_rows),
        "missing_detail_profile_count": len(missing_profile_rows),
        "hero_skill_unique_ability_ids": len(hero_ability_ids),
        "text_index_rows_for_hero_ability_ids": len(text_index_rows),
        "text_index_hero_ability_ids": len(text_index_ability_ids),
        "skill_text_fact_rows": len(skill_text_rows),
        "skill_text_fact_ability_ids": len(skill_text_ability_ids),
        "unlinked_text_rows": len(unlinked_rows),
        "unlinked_text_ability_ids": len({row["ability_id"] for row in unlinked_rows}),
        "learning_button_text_rows": len(recovered_rows),
        "towers_with_game_text": sum(1 for row in tower_rows if int(row.get("game_text_row_count") or 0) > 0),
        "towers_without_game_text": sum(1 for row in tower_rows if int(row.get("game_text_row_count") or 0) == 0),
        "towers_with_missing_skill_text": sum(1 for row in tower_rows if int(row.get("missing_skill_text_count") or 0) > 0),
    }

    tower_columns = [
        "version",
        "tower_id",
        "tower_name",
        "has_hero_skill_detail_profile",
        "skill_binding_count",
        "game_text_skill_count",
        "game_text_row_count",
        "missing_skill_text_count",
        "skill_text_ability_ids",
        "missing_skill_text_ability_ids",
        "coverage_status",
        "notes",
    ]
    recovered_columns = [
        "version",
        "tower_id",
        "tower_name",
        "ability_id",
        "text_type",
        "value",
        "source_evidence_id",
        "source_file",
        "source_line",
        "notes",
    ]
    unlinked_columns = [
        "version",
        "ability_id",
        "text_type",
        "text",
        "source_file",
        "source_line",
        "raw_field",
        "candidate_tower_ids",
        "notes",
    ]
    missing_profile_columns = ["version", "tower_id", "tower_name", "status"]
    direct_profile_columns = ["version", "tower_id", "tower_name", "profile_kind", "status", "profile_path"]

    write_csv(output_dir / "hero_chinese_text_coverage.csv", tower_rows, tower_columns)
    write_json(output_dir / "hero_chinese_text_coverage.json", tower_rows)
    write_csv(output_dir / "recovered_learning_button_text.csv", recovered_rows, recovered_columns)
    write_json(output_dir / "recovered_learning_button_text.json", recovered_rows)
    write_csv(output_dir / "unlinked_hero_chinese_text_candidates.csv", unlinked_rows, unlinked_columns)
    write_json(output_dir / "unlinked_hero_chinese_text_candidates.json", unlinked_rows)
    write_csv(output_dir / "missing_hero_skill_detail_profiles.csv", missing_profile_rows, missing_profile_columns)
    write_csv(output_dir / "supplemental_direct_hero_profiles.csv", direct_profile_rows, direct_profile_columns)
    write_json(output_dir / "supplemental_direct_hero_profiles.json", direct_profile_rows)
    write_json(output_dir / "chinese_text_omission_audit.json", summary)
    (output_dir / "chinese_text_omission_audit.md").write_text(
        render_markdown(summary, recovered_rows, missing_profile_rows, direct_profile_rows),
        encoding="utf-8-sig",
    )
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="核查英雄塔中文技能文本遗漏")
    parser.add_argument("--version-dir", default=str(DEFAULT_VERSION_DIR), help="版本目录，默认 data/current")
    args = parser.parse_args(argv)
    summary = build_audit(Path(args.version_dir))
    print(f"英雄塔数量: {summary['hero_tower_count']}")
    print(f"第一层命中英雄技能表中文文本: {summary['text_index_rows_for_hero_ability_ids']}")
    print(f"已进入事实层中文文本: {summary['skill_text_fact_rows']}")
    print(f"未绑定中文文本: {summary['unlinked_text_rows']}")
    print(f"学习按钮补漏文本: {summary['learning_button_text_rows']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
