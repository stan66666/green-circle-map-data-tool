#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""逐塔逐技能检查玩家中文说明与版本对比字段是否对齐。"""

from __future__ import annotations

import argparse
import csv
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]

FIELD_LABELS = {
    "description": "中文说明",
    "damage": "实际伤害",
    "damage_type": "伤害类型",
    "cooldown": "冷却",
    "range": "范围",
    "probability": "概率",
    "trigger": "触发条件",
    "duration": "持续时间",
    "resource_cost": "技能消耗",
    "targets": "作用目标",
    "effect": "实际效果",
}

EXPECTED_ORDER = (
    "damage",
    "damage_type",
    "cooldown",
    "range",
    "probability",
    "trigger",
    "duration",
    "resource_cost",
    "targets",
    "effect",
)

HIGH_PRIORITY_FIELDS = {"damage", "damage_type", "probability", "trigger"}

UNKNOWN_MARKERS = (
    "没有完整中文公式",
    "尚未核实",
    "未解析",
    "玩家系数",
    "未找到",
    "无法确认",
    "需要人工核对",
    "疑似",
)


def clean_text(value: Any) -> str:
    text = str(value or "")
    text = re.sub(r"\|c[0-9A-Fa-f]{8}", "", text)
    text = re.sub(r"\|[rRnN]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def valid_text(value: Any) -> bool:
    text = clean_text(value)
    return bool(text and not any(marker in text for marker in UNKNOWN_MARKERS))


def clean_skill_name(value: Any) -> str:
    def clean_one(item: str) -> str:
        item = re.sub(r"\[\*\d+\]", "", item)
        item = re.sub(
            r"\s*-\s*\[(?:等级\s*(?:\d+|Max)|Max|关闭)\]\s*$",
            "",
            item,
            flags=re.IGNORECASE,
        )
        item = re.sub(r"\s*[（(]?等级\s*\d+[）)]?\s*$", "", item)
        bracketed = re.fullmatch(r"\[([^\]]+)\]", item.strip())
        return (bracketed.group(1) if bracketed else item).strip()

    parts = [clean_one(item) for item in re.split(r"[,，]", clean_text(value))]
    parts = [item for item in parts if item]
    if not parts:
        return "未找到技能名称"
    if len(parts) > 1 and all(item == parts[0] for item in parts):
        return parts[0]
    return "、".join(parts)


def field_expectations(descriptions: list[str]) -> set[str]:
    text = "；".join(clean_text(item) for item in descriptions if valid_text(item))
    expected: set[str] = set()
    if re.search(
        r"(?:造成|给予|伤害为)[^。；]{0,90}伤害|"
        r"每次[^。；]{0,35}(?:造成|给予|附加)[^。；]{0,60}伤害|"
        r"每(?:道|个|秒)[^。；]{0,35}伤害|"
        r"\[(?=[^\]]*(?:\d|力量|敏捷|智力|属性|攻击力|魔法值|技能等级))"
        r"[^\]]+\][^。；]{0,35}伤害|"
        r"初始攻击力|具有\s*\[?[0-9.]+\]?\s*点?.*?攻击力|"
        r"造成(?:与)?[\u4e00-\u9fff]{1,8}(?:同等|相同|[0-9.]+%)的?伤害|"
        r"基础(?:伤害|攻击力)[0-9.]+%",
        text,
    ):
        expected.add("damage")
    if re.search(
        r"(?:普通|穿刺|魔法|混乱|通用|强化|英雄)(?:攻击|(?:无视护甲)?伤害)|"
        r"无视护甲(?:[^。；]{0,12}伤害)?",
        text,
    ):
        expected.add("damage_type")
    if re.search(
        r"冷却(?:时间)?[^。；]{0,18}\d+(?:\.\d+)?\s*秒|\bCD\s*\d+(?:\.\d+)?\s*秒?",
        text,
        flags=re.IGNORECASE,
    ):
        expected.add("cooldown")
    if re.search(
        r"\d+(?:\.\d+)?\s*(?:攻击)?范围|"
        r"(?:范围|距离|半径)(?:为|[:：])?\s*\d+(?:\.\d+)?|"
        r"(?:攻击范围|技能范围)",
        text,
    ):
        expected.add("range")
    if re.search(
        r"(?:\d+(?:\.\d+)?\s*%|\[[^\]]+\]\s*%)"
        r"[^。；]{0,18}(?:几率|机率|概率)|"
        r"(?:几率|机率|概率)[^。；]{0,18}"
        r"(?:\d+(?:\.\d+)?\s*%|\[[^\]]+\]\s*%)",
        text,
    ):
        expected.add("probability")
    if re.search(
        r"每攻击|攻击[^。；]{0,18}时|攻击敌人|每隔|每\d+次|"
        r"杀死[^。；]{0,18}(?:时|后)|击杀|受到[^。；]{0,18}时|"
        r"释放[^。；]{0,18}时|施放[^。；]{0,18}时|生命[^。；]{0,18}(?:低于|少于)",
        text,
    ):
        expected.add("trigger")
    if re.search(
        r"持续(?:时间)?[^。；]{0,12}\d+(?:\.\d+)?\s*(?:秒|波|次)|"
        r"(?:眩晕|晕眩|减速|沉默|定身|禁锢|无敌)[^。；]{0,18}\d+(?:\.\d+)?\s*秒",
        text,
    ):
        expected.add("duration")
    if re.search(r"(?:消耗|需要消耗)[^。；]{0,30}(?:魔法|金币|木材|力量|敏捷|智力)", text):
        expected.add("resource_cost")
    if re.search(
        r"作用目标|目标为|地面敌人|敌方地面单位|空中敌人|地面单位|空中单位|"
        r"只对[^。；]{0,18}(?:敌人|友军|建筑|树木)|攻击\s*\d+\s*个敌人",
        text,
    ):
        expected.add("targets")
    if re.search(
        r"增加|减少|提升|降低|切换|召唤|晕眩|减速|传送|遣返|弹射|"
        r"吸收|复制|偷取|重置|锁定|变身|获得|失效",
        text,
    ):
        expected.add("effect")
    return expected


def field_presence(fields: dict[str, str]) -> set[str]:
    present: set[str] = set()
    if any(key.endswith(":description") and valid_text(value) for key, value in fields.items()):
        present.add("description")
    if any(key.endswith(":damage") and valid_text(value) for key, value in fields.items()):
        present.add("damage")
    if any(key.endswith(":damage_type") and valid_text(value) for key, value in fields.items()):
        present.add("damage_type")
    if any(
        (key.endswith(":cooldown") or re.search(r"(?:^|[.:])Cool\d*$", key, flags=re.IGNORECASE))
        and valid_text(value)
        for key, value in fields.items()
    ):
        present.add("cooldown")
    if any(
        (
            key.endswith(":range")
            or re.search(r"(?:^|[.:])(?:Area|Rng)\d*$", key, flags=re.IGNORECASE)
        )
        and valid_text(value)
        for key, value in fields.items()
    ):
        present.add("range")
    if any(key.endswith(":probability") and valid_text(value) for key, value in fields.items()):
        present.add("probability")
    if any(key.endswith(":trigger") and valid_text(value) for key, value in fields.items()):
        present.add("trigger")
    if any(
        (
            key.endswith(":duration")
            or re.search(r"(?:^|[.:])(?:Dur|HeroDur|Cast)\d*$", key, flags=re.IGNORECASE)
        )
        and valid_text(value)
        for key, value in fields.items()
    ):
        present.add("duration")
    if any(
        (
            key.endswith(":resource_cost")
            or re.search(r"(?:^|[.:])(?:Cost|Mana)\d*$", key, flags=re.IGNORECASE)
        )
        and valid_text(value)
        for key, value in fields.items()
    ):
        present.add("resource_cost")
    if any(key.endswith(":targets") and valid_text(value) for key, value in fields.items()):
        present.add("targets")
    if any(
        re.search(r"(?:^|[.:])targs\d*$", key, flags=re.IGNORECASE)
        and valid_text(value)
        and clean_text(value) not in {"_", "-", "none", "null"}
        for key, value in fields.items()
    ):
        present.add("targets")
    if any(key.endswith(":effect") and valid_text(value) for key, value in fields.items()):
        present.add("effect")
    return present


def ability_fields(skill: dict[str, Any]) -> list[dict[str, Any]]:
    fields = {
        str(key): clean_text(value)
        for key, value in (skill.get("fields") or {}).items()
    }
    ability_ids = sorted(
        {
            match.group(1)
            for key in fields
            if (match := re.match(r"^ability:([^:]+):name$", key))
        }
    )
    if not ability_ids:
        ability_ids = [str(skill.get("skill_key") or "").strip()]

    rows: list[dict[str, Any]] = []
    for ability_id in ability_ids:
        prefix = f"ability:{ability_id}:"
        selected = {key: value for key, value in fields.items() if key.startswith(prefix)}
        name = selected.get(f"{prefix}name") or skill.get("name") or ""
        description = selected.get(f"{prefix}description") or ""
        rows.append(
            {
                "ability_ids": [ability_id] if ability_id else [],
                "skill_name": clean_skill_name(name),
                "descriptions": [description] if valid_text(description) else [],
                "fields": selected,
            }
        )
    return rows


def name_token(value: str) -> str:
    return re.sub(r"[\[\]（）()\s]", "", clean_skill_name(value))


def merge_skill_rows(
    evidence_skill: dict[str, Any], profile_skill: dict[str, Any] | None
) -> list[dict[str, Any]]:
    rows = ability_fields(evidence_skill)
    profile_descriptions = [
        clean_text(item)
        for item in (profile_skill or {}).get("descriptions") or []
        if valid_text(item)
    ]
    for row in rows:
        token = name_token(row["skill_name"])
        if len(token) >= 2:
            for description in profile_descriptions:
                if token in name_token(description) and description not in row["descriptions"]:
                    row["descriptions"].append(description)
    if len(rows) == 1:
        for description in profile_descriptions:
            if description not in rows[0]["descriptions"]:
                rows[0]["descriptions"].append(description)

    merged: dict[str, dict[str, Any]] = {}
    for row in rows:
        key = row["skill_name"]
        target = merged.setdefault(
            key,
            {
                "ability_ids": [],
                "skill_name": row["skill_name"],
                "descriptions": [],
                "fields": {},
            },
        )
        for ability_id in row["ability_ids"]:
            if ability_id and ability_id not in target["ability_ids"]:
                target["ability_ids"].append(ability_id)
        for description in row["descriptions"]:
            if description not in target["descriptions"]:
                target["descriptions"].append(description)
        target["fields"].update(row["fields"])
    return list(merged.values())


def audit_skill(row: dict[str, Any]) -> dict[str, Any]:
    descriptions = row["descriptions"]
    expected = field_expectations(descriptions)
    present = field_presence(row["fields"])
    missing = [field for field in EXPECTED_ORDER if field in expected and field not in present]
    if not descriptions:
        status = "MISSING_TEXT"
        notes = "当前对比证据没有可确认的中文技能说明"
    elif missing:
        status = "REVIEW"
        labels = "、".join(FIELD_LABELS[field] for field in missing)
        notes = f"中文说明明确涉及这些内容，但尚未形成独立可比较字段：{labels}"
    else:
        status = "PASS"
        notes = "中文说明与当前可识别字段已对齐"
    return {
        "skill_name": row["skill_name"],
        "ability_ids": row["ability_ids"],
        "descriptions": descriptions,
        "description_count": len(descriptions),
        "expected_fields": [field for field in EXPECTED_ORDER if field in expected],
        "present_fields": [field for field in FIELD_LABELS if field in present],
        "missing_fields": missing,
        "priority": (
            "HIGH"
            if any(field in HIGH_PRIORITY_FIELDS for field in missing)
            else "MEDIUM"
            if missing or not descriptions
            else "PASS"
        ),
        "status": status,
        "notes": notes,
    }


def audit_category(
    category: str,
    profiles: list[dict[str, Any]],
    evidence: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    profile_by_tower = {str(item.get("tower_id")): item for item in profiles}
    towers: list[dict[str, Any]] = []
    for actual_tower in evidence:
        tower_id = str(actual_tower.get("tower_key") or "")
        profile_tower = profile_by_tower.get(tower_id, {})
        profile_skills = {
            str(item.get("skill_key") or ""): item
            for item in profile_tower.get("skills") or []
        }
        merged_by_name: dict[str, dict[str, Any]] = {}
        for evidence_skill in actual_tower.get("skills") or []:
            profile_skill = profile_skills.get(str(evidence_skill.get("skill_key") or ""))
            for row in merge_skill_rows(evidence_skill, profile_skill):
                target = merged_by_name.setdefault(
                    row["skill_name"],
                    {
                        "ability_ids": [],
                        "skill_name": row["skill_name"],
                        "descriptions": [],
                        "fields": {},
                    },
                )
                for ability_id in row["ability_ids"]:
                    if ability_id not in target["ability_ids"]:
                        target["ability_ids"].append(ability_id)
                for description in row["descriptions"]:
                    if description not in target["descriptions"]:
                        target["descriptions"].append(description)
                target["fields"].update(row["fields"])
        skills = [audit_skill(row) for row in merged_by_name.values()]
        skills.sort(key=lambda item: (item["status"] == "PASS", item["skill_name"]))
        status_counts = Counter(item["status"] for item in skills)
        tower_status = (
            "MISSING_TEXT"
            if status_counts["MISSING_TEXT"]
            else "REVIEW"
            if status_counts["REVIEW"]
            else "PASS"
        )
        missing_fields = Counter(
            field for skill in skills for field in skill["missing_fields"]
        )
        towers.append(
            {
                "category": category,
                "tower_id": tower_id,
                "tower_name": clean_text(actual_tower.get("tower_name")),
                "status": tower_status,
                "skill_count": len(skills),
                "pass_count": status_counts["PASS"],
                "review_count": status_counts["REVIEW"],
                "missing_text_count": status_counts["MISSING_TEXT"],
                "high_priority_count": sum(
                    skill["priority"] == "HIGH" for skill in skills
                ),
                "missing_field_counts": dict(missing_fields),
                "skills": skills,
            }
        )
    towers.sort(key=lambda item: item["tower_name"])
    return towers


def category_field_coverage(towers: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    skills = [skill for tower in towers for skill in tower["skills"]]
    result: dict[str, dict[str, int]] = {}
    for field in EXPECTED_ORDER:
        expected = sum(field in skill["expected_fields"] for skill in skills)
        missing = sum(field in skill["missing_fields"] for skill in skills)
        present = expected - missing
        result[field] = {"expected": expected, "present": present, "missing": missing}
    return result


def audit_database_category(
    category: str, modules: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    towers: list[dict[str, Any]] = []
    for module in modules:
        tower = module.get("tower") or {}
        skills: list[dict[str, Any]] = []
        for skill in module.get("skills") or []:
            actual_data = skill.get("actual_data") or {}
            row = {
                "ability_ids": [],
                "skill_name": clean_skill_name(skill.get("name")),
                "descriptions": [
                    clean_text(value)
                    for value in skill.get("descriptions") or []
                    if valid_text(value)
                ],
                "fields": {
                    f"group:{field}": clean_text(value)
                    for field, value in actual_data.items()
                    if valid_text(value)
                },
            }
            skills.append(audit_skill(row))
        status_counts = Counter(item["status"] for item in skills)
        tower_status = (
            "MISSING_TEXT"
            if status_counts["MISSING_TEXT"]
            else "REVIEW"
            if status_counts["REVIEW"]
            else "PASS"
        )
        missing_fields = Counter(
            field for skill in skills for field in skill["missing_fields"]
        )
        towers.append(
            {
                "category": category,
                "tower_id": clean_text(tower.get("tower_id")),
                "tower_name": clean_text(tower.get("tower_name")),
                "status": tower_status,
                "skill_count": len(skills),
                "pass_count": status_counts["PASS"],
                "review_count": status_counts["REVIEW"],
                "missing_text_count": status_counts["MISSING_TEXT"],
                "high_priority_count": sum(
                    skill["priority"] == "HIGH" for skill in skills
                ),
                "missing_field_counts": dict(missing_fields),
                "skills": skills,
            }
        )
    towers.sort(key=lambda item: item["tower_name"])
    return towers


def audit_tower_database_modules(
    hero_modules: list[dict[str, Any]], growth_modules: list[dict[str, Any]]
) -> dict[str, Any]:
    hero = audit_database_category("英雄塔", hero_modules)
    growth = audit_database_category("成长塔", growth_modules)
    towers = [*hero, *growth]
    skills = [skill for tower in towers for skill in tower["skills"]]
    status_counts = Counter(skill["status"] for skill in skills)
    return {
        "summary": {
            "hero_tower_count": len(hero),
            "growth_tower_count": len(growth),
            "hero_skill_count": sum(item["skill_count"] for item in hero),
            "growth_skill_count": sum(item["skill_count"] for item in growth),
            "pass_count": status_counts["PASS"],
            "review_count": status_counts["REVIEW"],
            "missing_text_count": status_counts["MISSING_TEXT"],
            "hero_towers_needing_review": sum(item["status"] != "PASS" for item in hero),
            "growth_towers_needing_review": sum(item["status"] != "PASS" for item in growth),
            "hero_field_coverage": category_field_coverage(hero),
            "growth_field_coverage": category_field_coverage(growth),
        },
        "hero_towers": hero,
        "growth_towers": growth,
    }


def audit_documents(
    profiles: dict[str, Any],
    evidence: dict[str, Any],
    manifest: dict[str, Any] | None = None,
) -> dict[str, Any]:
    hero = audit_category(
        "英雄塔", profiles.get("hero_towers") or [], evidence.get("hero_towers") or []
    )
    growth = audit_category(
        "成长塔",
        profiles.get("growth_towers") or [],
        evidence.get("growth_towers") or [],
    )
    towers = [*hero, *growth]
    skills = [skill for tower in towers for skill in tower["skills"]]
    status_counts = Counter(skill["status"] for skill in skills)
    missing_fields = Counter(field for skill in skills for field in skill["missing_fields"])
    hero_coverage = category_field_coverage(hero)
    growth_coverage = category_field_coverage(growth)
    return {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "map_sha256": clean_text((manifest or {}).get("mapSha256") or evidence.get("map_sha256")),
        "source_file": clean_text((manifest or {}).get("sourceFile")),
        "summary": {
            "hero_tower_count": len(hero),
            "growth_tower_count": len(growth),
            "hero_skill_count": sum(tower["skill_count"] for tower in hero),
            "growth_skill_count": sum(tower["skill_count"] for tower in growth),
            "pass_count": status_counts["PASS"],
            "review_count": status_counts["REVIEW"],
            "missing_text_count": status_counts["MISSING_TEXT"],
            "missing_field_counts": dict(missing_fields),
            "hero_towers_needing_review": sum(item["status"] != "PASS" for item in hero),
            "growth_towers_needing_review": sum(item["status"] != "PASS" for item in growth),
            "hero_field_coverage": hero_coverage,
            "growth_field_coverage": growth_coverage,
        },
        "hero_towers": hero,
        "growth_towers": growth,
    }


def player_labels(fields: list[str]) -> str:
    return "、".join(FIELD_LABELS[field] for field in fields) or "无"


def render_markdown(document: dict[str, Any]) -> str:
    summary = document["summary"]
    lines = [
        "# 塔技能对比数据完整性审计",
        "",
        "本报告逐塔逐技能检查中文说明是否已经拆成可稳定对比的实际字段。",
        "中文说明存在但实际字段未独立绑定时，标记为“待补”；不根据技能效果猜测缺失值。",
        "",
        "## 总体结果",
        "",
        f"- 英雄塔：{summary['hero_tower_count']} 座，技能项 {summary['hero_skill_count']} 条",
        f"- 成长塔：{summary['growth_tower_count']} 座，技能项 {summary['growth_skill_count']} 条",
        f"- 当前通过：{summary['pass_count']} 条",
        f"- 需要补齐实际字段：{summary['review_count']} 条",
        f"- 说明不足、无法判定实际字段：{summary['missing_text_count']} 条",
        "",
        "## 英雄塔实际字段覆盖",
        "",
        "| 实际数据 | 说明中明确涉及 | 已形成可对比字段 | 待补 |",
        "| --- | ---: | ---: | ---: |",
    ]
    for field in EXPECTED_ORDER:
        coverage = summary.get("hero_field_coverage", {}).get(
            field, {"expected": 0, "present": 0, "missing": 0}
        )
        lines.append(
            f"| {FIELD_LABELS[field]} | {coverage['expected']} | {coverage['present']} | {coverage['missing']} |"
        )
    lines.extend(
        [
        "",
        "## 英雄塔补齐优先队列",
        "",
        "| 塔名 | 高优先技能 | 全部待补技能 | 无法判定 |",
        "| --- | ---: | ---: | ---: |",
        ]
    )
    for tower in sorted(
        document["hero_towers"],
        key=lambda item: (
            -item.get("high_priority_count", 0),
            -item["review_count"],
            item["tower_name"],
        ),
    ):
        lines.append(
            f"| {tower['tower_name']} | {tower.get('high_priority_count', 0)} | {tower['review_count']} | "
            f"{tower['missing_text_count']} |"
        )
    lines.extend(
        [
            "",
            "## 英雄塔总览",
            "",
            "| 塔名 | 技能项 | 通过 | 待补 | 无法判定 | 主要待补内容 |",
            "| --- | ---: | ---: | ---: | ---: | --- |",
        ]
    )
    for tower in document["hero_towers"]:
        missing = "、".join(
            f"{FIELD_LABELS[field]}{count}项"
            for field, count in tower["missing_field_counts"].items()
        ) or "无"
        lines.append(
            f"| {tower['tower_name']} | {tower['skill_count']} | {tower['pass_count']} | "
            f"{tower['review_count']} | {tower['missing_text_count']} | {missing} |"
        )
    lines.extend(["", "## 英雄塔逐塔详情", ""])
    for tower in document["hero_towers"]:
        lines.extend([f"### {tower['tower_name']}", ""])
        issue_skills = [skill for skill in tower["skills"] if skill["status"] != "PASS"]
        if not issue_skills:
            lines.extend(["- 当前检查项全部通过。", ""])
            continue
        lines.extend(
            [
                "| 技能 | 状态 | 已有内容 | 需要补齐 | 说明 |",
                "| --- | --- | --- | --- | --- |",
            ]
        )
        for skill in issue_skills:
            status = "无法判定" if skill["status"] == "MISSING_TEXT" else "待补"
            lines.append(
                f"| {skill['skill_name']} | {status} | {player_labels(skill['present_fields'])} | "
                f"{player_labels(skill['missing_fields'])} | {skill['notes']} |"
            )
        lines.append("")
    lines.extend(
        [
            "## 成长塔总览",
            "",
            "| 塔名 | 技能项 | 通过 | 待补 | 无法判定 | 主要待补内容 |",
            "| --- | ---: | ---: | ---: | ---: | --- |",
        ]
    )
    for tower in document["growth_towers"]:
        missing = "、".join(
            f"{FIELD_LABELS[field]}{count}项"
            for field, count in tower["missing_field_counts"].items()
        ) or "无"
        lines.append(
            f"| {tower['tower_name']} | {tower['skill_count']} | {tower['pass_count']} | "
            f"{tower['review_count']} | {tower['missing_text_count']} | {missing} |"
        )
    lines.extend(["", "## 成长塔逐塔详情", ""])
    for tower in document["growth_towers"]:
        lines.extend([f"### {tower['tower_name']}", ""])
        issue_skills = [skill for skill in tower["skills"] if skill["status"] != "PASS"]
        if not issue_skills:
            lines.extend(["- 当前检查项全部通过。", ""])
            continue
        lines.extend(
            [
                "| 技能 | 状态 | 已有内容 | 需要补齐 | 说明 |",
                "| --- | --- | --- | --- | --- |",
            ]
        )
        for skill in issue_skills:
            status = "无法判定" if skill["status"] == "MISSING_TEXT" else "待补"
            lines.append(
                f"| {skill['skill_name']} | {status} | {player_labels(skill['present_fields'])} | "
                f"{player_labels(skill['missing_fields'])} | {skill['notes']} |"
            )
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def write_outputs(document: dict[str, Any], output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "tower_skill_completeness.json").write_text(
        json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "tower_skill_completeness.md").write_text(
        render_markdown(document), encoding="utf-8"
    )
    rows = []
    for tower in [*document["hero_towers"], *document["growth_towers"]]:
        for skill in tower["skills"]:
            rows.append(
                {
                    "category": tower["category"],
                    "tower_id": tower["tower_id"],
                    "tower_name": tower["tower_name"],
                    "skill_name": skill["skill_name"],
                    "ability_ids": "、".join(skill["ability_ids"]),
                    "status": skill["status"],
                    "present_fields": "、".join(skill["present_fields"]),
                    "missing_fields": "、".join(skill["missing_fields"]),
                    "notes": skill["notes"],
                }
            )
    columns = list(rows[0]) if rows else []
    with (output_dir / "tower_skill_completeness.csv").open(
        "w", encoding="utf-8-sig", newline=""
    ) as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def build_audit(artifact_root: Path, output_dir: Path | None = None) -> dict[str, Any]:
    profile_root = artifact_root / "player_profiles"
    profiles = json.loads((profile_root / "player_profiles.json").read_text(encoding="utf-8"))
    evidence = json.loads(
        (profile_root / "comparison_evidence.json").read_text(encoding="utf-8")
    )
    manifest_path = artifact_root / "manifest.json"
    manifest = (
        json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest_path.exists()
        else {}
    )
    document = audit_documents(profiles, evidence, manifest)
    database_root = artifact_root / "tower_database"
    index_path = database_root / "index.json"
    if index_path.exists():
        index = json.loads(index_path.read_text(encoding="utf-8"))

        def load_modules(key: str) -> list[dict[str, Any]]:
            return [
                json.loads((database_root / row["path"]).read_text(encoding="utf-8"))
                for row in index.get(key) or []
            ]

        document["tower_database_audit"] = audit_tower_database_modules(
            load_modules("hero_towers"), load_modules("growth_towers")
        )
    target_dir = output_dir or artifact_root / "audit"
    write_outputs(document, target_dir)
    if document.get("tower_database_audit"):
        (target_dir / "tower_database_completeness.json").write_text(
            json.dumps(
                document["tower_database_audit"], ensure_ascii=False, indent=2
            )
            + "\n",
            encoding="utf-8",
        )
    return document


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="逐塔逐技能检查版本对比数据完整性")
    parser.add_argument("--artifact-root", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args(argv)
    document = build_audit(args.artifact_root, args.output_dir)
    print(json.dumps(document["summary"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
