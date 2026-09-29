#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""只读审计全部地图版本中的塔、怪物和技能伤害数据。"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sqlite3
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parents[1]
UNKNOWN_MARKERS = ("未找到", "需要人工核对", "无法确认", "疑似", "没有完整中文公式", "尚未核实", "未解析", "玩家系数")
DAMAGE_TYPE_PATTERN = re.compile(
    r"普通|魔法|英雄|混乱|穿刺|攻城|强化|无视护甲|不无视护甲"
)
OFFENSIVE_DAMAGE_PATTERN = re.compile(
    r"造成[^。；]{0,80}伤害|附带[^。；]{0,80}伤害|"
    r"每秒[^。；]{0,50}伤害|伤害值|区域性伤害|持续性伤害|"
    r"增加其[^。；]{0,40}伤害"
)
EXPLICIT_DAMAGE_PATTERN = re.compile(
    r"(?:造成|附带|每秒)[^。；]{0,40}?"
    r"(?:\d+(?:\.\d+)?\s*%?|攻击力|最大生命|当前生命)"
    r"[^。；]{0,25}?伤害"
    r"|(?:\d+(?:\.\d+)?\s*%|攻击力)[^。；]{0,25}?伤害"
    r"|(?:扣除|消耗)[^。；]{0,30}?(?:最大生命|当前生命)[^。；]{0,20}?\d+(?:\.\d+)?\s*%"
)
REQUIRED_ATTACK_FIELDS = ("damage", "attackType", "interval", "range")


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_text(value: Any) -> str:
    text = str(value or "")
    text = re.sub(r"\|c[0-9A-Fa-f]{8}", "", text)
    text = re.sub(r"\|[rRnN]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def is_known(value: Any) -> bool:
    text = clean_text(value)
    return bool(text and not any(marker in text for marker in UNKNOWN_MARKERS))


def descriptions(skill: dict[str, Any]) -> list[str]:
    values = skill.get("descriptions") or []
    if not values:
        values = [ability.get("description", "") for ability in skill.get("abilities") or []]
    return [clean_text(value) for value in values if is_known(value)]


def tower_identity(module: dict[str, Any], fallback: str) -> tuple[str, str]:
    tower = module.get("tower") or {}
    tower_id = str(tower.get("tower_id") or tower.get("id") or fallback)
    tower_name = str(tower.get("tower_name") or tower.get("name") or tower_id)
    return tower_id, tower_name


@dataclass
class CategoryAudit:
    category: str
    tower_count: int = 0
    skill_count: int = 0
    ability_count: int = 0
    missing_text_count: int = 0
    missing_ability_text_count: int = 0
    ability_without_independent_tooltip_count: int = 0
    missing_source_count: int = 0
    expected_damage_count: int = 0
    missing_damage_count: int = 0
    confirmed_damage_gap_count: int = 0
    known_damage_with_script_source_count: int = 0
    known_damage_without_script_source_count: int = 0
    missing_damage_with_script_source_count: int = 0
    missing_damage_without_script_source_count: int = 0
    expected_damage_type_count: int = 0
    missing_damage_type_count: int = 0
    manual_review_count: int = 0
    manual_review_missing_note_count: int = 0
    map_hash_mismatch_count: int = 0
    anomalies: list[dict[str, Any]] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "category": self.category,
            "towerCount": self.tower_count,
            "skillCount": self.skill_count,
            "abilityCount": self.ability_count,
            "missingTextCount": self.missing_text_count,
            "missingAbilityTextCount": self.missing_ability_text_count,
            "abilityWithoutIndependentTooltipCount": self.ability_without_independent_tooltip_count,
            "missingSourceCount": self.missing_source_count,
            "expectedDamageCount": self.expected_damage_count,
            "missingDamageCount": self.missing_damage_count,
            "confirmedDamageGapCount": self.confirmed_damage_gap_count,
            "knownDamageWithScriptSourceCount": self.known_damage_with_script_source_count,
            "knownDamageWithoutScriptSourceCount": self.known_damage_without_script_source_count,
            "missingDamageWithScriptSourceCount": self.missing_damage_with_script_source_count,
            "missingDamageWithoutScriptSourceCount": self.missing_damage_without_script_source_count,
            "expectedDamageTypeCount": self.expected_damage_type_count,
            "missingDamageTypeCount": self.missing_damage_type_count,
            "manualReviewCount": self.manual_review_count,
            "manualReviewMissingNoteCount": self.manual_review_missing_note_count,
            "mapHashMismatchCount": self.map_hash_mismatch_count,
            "anomalies": self.anomalies,
        }


def audit_tower_category(
    folder: Path,
    category: str,
    map_sha256: str,
) -> CategoryAudit:
    result = CategoryAudit(category=category)
    files = sorted(folder.glob("*.json")) if folder.exists() else []
    result.tower_count = len(files)

    for path in files:
        module = read_json(path)
        tower_id, tower_name = tower_identity(module, path.stem)
        if str(module.get("map_sha256") or "").lower() != map_sha256.lower():
            result.map_hash_mismatch_count += 1
            result.anomalies.append(
                {
                    "severity": "FAIL",
                    "kind": "tower_map_hash_mismatch",
                    "towerId": tower_id,
                    "towerName": tower_name,
                    "file": str(path),
                }
            )

        for skill in module.get("skills") or []:
            result.skill_count += 1
            skill_name = clean_text(skill.get("name")) or "未命名技能"
            skill_id = str(skill.get("skill_id") or "")
            skill_descriptions = descriptions(skill)
            expected = set(skill.get("expected_fields") or [])
            actual = skill.get("actual_data") or {}
            sources = skill.get("sources") or []
            abilities = skill.get("abilities") or []
            result.ability_count += len(abilities)

            for ability in abilities:
                if is_known(ability.get("description")):
                    continue
                if skill_descriptions:
                    result.ability_without_independent_tooltip_count += 1
                    continue
                result.missing_ability_text_count += 1
                result.anomalies.append(
                    {
                        "severity": "REVIEW",
                        "kind": "missing_ability_chinese_text",
                        "towerId": tower_id,
                        "towerName": tower_name,
                        "skillId": skill_id,
                        "skillName": skill_name,
                        "abilityId": ability.get("ability_id"),
                        "abilityName": ability.get("name"),
                    }
                )

            if not skill_descriptions:
                result.missing_text_count += 1
                result.anomalies.append(
                    {
                        "severity": "REVIEW",
                        "kind": "missing_chinese_text",
                        "towerId": tower_id,
                        "towerName": tower_name,
                        "skillId": skill_id,
                        "skillName": skill_name,
                    }
                )
            if not sources:
                result.missing_source_count += 1
                result.anomalies.append(
                    {
                        "severity": "FAIL",
                        "kind": "missing_skill_source",
                        "towerId": tower_id,
                        "towerName": tower_name,
                        "skillId": skill_id,
                        "skillName": skill_name,
                    }
                )
            if skill.get("needs_manual_review"):
                result.manual_review_count += 1
                review_notes = skill.get("review_notes") or []
                if not any(clean_text(note) for note in review_notes):
                    result.manual_review_missing_note_count += 1
                    result.anomalies.append(
                        {
                            "severity": "FAIL",
                            "kind": "manual_review_without_reason",
                            "towerId": tower_id,
                            "towerName": tower_name,
                            "skillId": skill_id,
                            "skillName": skill_name,
                        }
                    )

            if "damage" in expected:
                result.expected_damage_count += 1
                has_script_source = any(
                    source.get("source_type") == "script_calculation"
                    for source in sources
                )
                if is_known(actual.get("damage")):
                    if has_script_source:
                        result.known_damage_with_script_source_count += 1
                    else:
                        result.known_damage_without_script_source_count += 1
                else:
                    result.missing_damage_count += 1
                    if has_script_source:
                        result.missing_damage_with_script_source_count += 1
                    else:
                        result.missing_damage_without_script_source_count += 1
                    combined = "；".join(skill_descriptions)
                    damage_text = clean_text(actual.get("damage"))
                    unresolved_script = has_script_source and any(
                        marker in damage_text
                        for marker in ("玩家系数", "没有完整中文公式", "未解析")
                    )
                    confirmed = bool(EXPLICIT_DAMAGE_PATTERN.search(combined)) and not unresolved_script
                    if confirmed:
                        result.confirmed_damage_gap_count += 1
                    result.anomalies.append(
                        {
                            "severity": "FAIL" if confirmed else "REVIEW",
                            "kind": (
                                "unresolved_script_formula" if unresolved_script
                                else "confirmed_damage_gap" if confirmed
                                else "unresolved_damage"
                            ),
                            "towerId": tower_id,
                            "towerName": tower_name,
                            "skillId": skill_id,
                            "skillName": skill_name,
                            "description": combined,
                            **({
                                "recordedDamage": damage_text,
                                "damageEvidenceHash": hashlib.sha256(damage_text.encode("utf-8")).hexdigest(),
                            } if unresolved_script else {}),
                        }
                    )

            if "damage_type" in expected:
                result.expected_damage_type_count += 1
                if not is_known(actual.get("damage_type")):
                    result.missing_damage_type_count += 1
                    result.anomalies.append(
                        {
                            "severity": "REVIEW",
                            "kind": "unresolved_damage_type",
                            "towerId": tower_id,
                            "towerName": tower_name,
                            "skillId": skill_id,
                            "skillName": skill_name,
                        }
                    )
    return result


def unique_monsters(waves: Iterable[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    for wave in waves:
        for monster in wave.get("candidates") or []:
            monster_id = str(monster.get("monsterId") or monster.get("unitId") or "")
            if monster_id:
                found.setdefault(monster_id, monster)
    return found


def unique_retained_abilities(repository: dict[str, Any]) -> dict[str, dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    for key in ("beastmasterPets", "fumoPets"):
        for pet in repository.get(key) or []:
            for ability in pet.get("retainedAbilities") or []:
                ability_id = str(ability.get("abilityId") or "")
                if ability_id:
                    found.setdefault(ability_id, ability)
    return found


def ability_damage_type_known(ability: dict[str, Any]) -> bool:
    if is_known(ability.get("nativeDamageTypeText")) and is_known(
        ability.get("nativeDamageBehaviorText")
    ):
        return True
    parts = [clean_text(ability.get("actualEffectText"))]
    for effect in ability.get("scriptDamageEffects") or []:
        parts.extend(
            [clean_text(effect.get("attackType")), clean_text(effect.get("damageType"))]
        )
    return bool(DAMAGE_TYPE_PATTERN.search(" ".join(parts)))


def operational_attack_forms(monster: dict[str, Any]) -> list[dict[str, Any]]:
    variants = monster.get("petAttackVariants") or []
    rows = [
        form
        for variant in variants
        for form in (variant.get("attackForms") or [])
        if isinstance(form, dict)
    ]
    if not rows:
        rows = [
            form
            for form in (monster.get("attackForms") or [])
            if isinstance(form, dict)
        ]
    unique: dict[str, dict[str, Any]] = {}
    for row in rows:
        key = json.dumps(
            {
                "slot": row.get("slot"),
                "damage": row.get("damage"),
                "attackType": row.get("attackType"),
                "interval": row.get("interval"),
                "range": row.get("range"),
                "operationalStatus": row.get("operationalStatus"),
            },
            ensure_ascii=False,
            sort_keys=True,
        )
        unique.setdefault(key, row)
    return list(unique.values())


def audit_monsters(repository_path: Path, map_sha256: str) -> dict[str, Any]:
    if not repository_path.exists():
        return {
            "status": "FAIL",
            "missingRepository": True,
            "anomalies": [{"severity": "FAIL", "kind": "missing_monster_repository"}],
        }

    repository = read_json(repository_path)
    anomalies: list[dict[str, Any]] = []
    waves = repository.get("waves") or []
    wave_numbers = sorted({int(wave.get("waveNumber")) for wave in waves})
    missing_waves = [number for number in range(1, 49) if number not in wave_numbers]
    monsters = unique_monsters(waves)

    if str(repository.get("mapSha256") or "").lower() != map_sha256.lower():
        anomalies.append({"severity": "FAIL", "kind": "monster_map_hash_mismatch"})
    for number in missing_waves:
        anomalies.append(
            {"severity": "FAIL", "kind": "missing_wave", "waveNumber": number}
        )

    missing_core_fields: list[dict[str, Any]] = []
    incomplete_attack_forms: list[dict[str, Any]] = []
    confirmed_invalid_attack_forms: list[dict[str, Any]] = []
    for monster_id, monster in monsters.items():
        for field_name in ("name", "health", "armorValue", "armorType"):
            if not is_known(monster.get(field_name)):
                missing_core_fields.append(
                    {
                        "monsterId": monster_id,
                        "monsterName": monster.get("name") or monster_id,
                        "field": field_name,
                    }
                )
        for attack in operational_attack_forms(monster):
            if attack.get("operationalStatus") == "invalid":
                confirmed_invalid_attack_forms.append(
                    {
                        "monsterId": monster_id,
                        "monsterName": monster.get("name") or monster_id,
                        "slot": attack.get("slot"),
                        "missingFields": ["interval"],
                        "status": "invalid",
                        "sourceStatus": "warcraft_weapon_schema_and_map_attack_enable_chain",
                        "conclusion": attack.get("operationalStatusText"),
                    }
                )
                continue
            missing = [
                field_name
                for field_name in REQUIRED_ATTACK_FIELDS
                if not is_known(attack.get(field_name))
            ]
            if missing:
                incomplete_attack_forms.append(
                    {
                        "monsterId": monster_id,
                        "monsterName": monster.get("name") or monster_id,
                        "slot": attack.get("slot"),
                        "missingFields": missing,
                        "sourceStatus": "map_and_verified_standard_defaults_do_not_declare_field",
                    }
                )

    retained = unique_retained_abilities(repository)
    retained_damage_gaps: list[dict[str, Any]] = []
    retained_damage_type_gaps: list[dict[str, Any]] = []
    for ability_id, ability in retained.items():
        description = clean_text(ability.get("description"))
        if not OFFENSIVE_DAMAGE_PATTERN.search(description):
            continue
        item = {
            "abilityId": ability_id,
            "abilityName": ability.get("name") or ability_id,
            "description": description,
        }
        if not is_known(ability.get("actualEffectText")):
            retained_damage_gaps.append(item)
        if not ability_damage_type_known(ability):
            retained_damage_type_gaps.append(item)

    rules = repository.get("captureRules") or {}
    random_skill_summary: dict[str, Any] = {}
    unique_random_type_gaps: dict[str, dict[str, Any]] = {}
    unique_random_actual_gaps: dict[str, dict[str, Any]] = {}
    for role in ("beastmaster", "fumo"):
        pool = (rules.get(role) or {}).get("randomSkillPool") or []
        ability_count = 0
        damaging_count = 0
        for skill in pool:
            for ability in skill.get("abilities") or []:
                ability_count += 1
                combined = " ".join(
                    [
                        clean_text(ability.get("description")),
                        clean_text(ability.get("actualEffectText")),
                    ]
                )
                if not OFFENSIVE_DAMAGE_PATTERN.search(combined):
                    continue
                damaging_count += 1
                ability_id = str(ability.get("abilityId") or skill.get("name") or "")
                item = {
                    "abilityId": ability_id,
                    "abilityName": ability.get("name") or skill.get("name") or ability_id,
                    "roles": [role],
                }
                if not is_known(ability.get("actualEffectText")):
                    existing = unique_random_actual_gaps.setdefault(
                        ability_id,
                        {
                            **item,
                            "sourceStatus": "map_object_and_script_do_not_declare_actual_effect",
                        },
                    )
                    if role not in existing["roles"]:
                        existing["roles"].append(role)
                if not ability_damage_type_known(ability):
                    existing = unique_random_type_gaps.setdefault(
                        ability_id,
                        {
                            **item,
                            "sourceStatus": "map_object_and_script_do_not_declare_damage_type",
                        },
                    )
                    if role not in existing["roles"]:
                        existing["roles"].append(role)
        random_skill_summary[role] = {
            "poolCount": len(pool),
            "abilityCount": ability_count,
            "damagingAbilityCount": damaging_count,
        }

    pets = repository.get("beastmasterPets") or []
    cast_point_missing: list[dict[str, Any]] = []
    cast_backswing_missing: list[dict[str, Any]] = []
    for pet in pets:
        timing = pet.get("skillCastTiming") or {}
        item = {
            "monsterId": pet.get("monsterId"),
            "monsterName": pet.get("name"),
            "sourceStatus": "map_and_verified_standard_defaults_do_not_declare_field",
        }
        if not is_known(timing.get("castPoint")):
            cast_point_missing.append(item)
        if not is_known(timing.get("castBackswing")):
            cast_backswing_missing.append(item)

    for item in missing_core_fields:
        anomalies.append({"severity": "FAIL", "kind": "missing_monster_field", **item})
    for item in incomplete_attack_forms:
        # 空攻击栏常来自基础单位默认值或未启用的第二攻击栏，不能直接断言为错误。
        anomalies.append({"severity": "REVIEW", "kind": "incomplete_attack_form", **item})
    for item in retained_damage_gaps:
        anomalies.append({"severity": "REVIEW", "kind": "retained_ability_damage_gap", **item})
    for item in unique_random_actual_gaps.values():
        anomalies.append({"severity": "FAIL", "kind": "random_skill_actual_damage_gap", **item})
    for item in unique_random_type_gaps.values():
        anomalies.append({"severity": "REVIEW", "kind": "random_skill_damage_type_gap", **item})

    return {
        "status": "FAIL" if any(item["severity"] == "FAIL" for item in anomalies) else (
            "REVIEW" if anomalies else "PASS"
        ),
        "mapHashMatches": not any(
            item["kind"] == "monster_map_hash_mismatch" for item in anomalies
        ),
        "waveCount": len(wave_numbers),
        "missingWaveNumbers": missing_waves,
        "uniqueMonsterCount": len(monsters),
        "missingCoreFieldCount": len(missing_core_fields),
        "incompleteAttackFormCount": len(incomplete_attack_forms),
        "confirmedInvalidAttackFormCount": len(confirmed_invalid_attack_forms),
        "beastmasterPetCount": len(repository.get("beastmasterPets") or []),
        "fumoPetCount": len(repository.get("fumoPets") or []),
        "uniqueRetainedAbilityCount": len(retained),
        "retainedAbilityNeedsReviewCount": sum(
            1 for ability in retained.values() if ability.get("needsManualReview")
        ),
        "retainedAbilityDamageGapCount": len(retained_damage_gaps),
        "retainedAbilityDamageTypeGapCount": len(retained_damage_type_gaps),
        "randomSkills": random_skill_summary,
        "randomSkillActualDamageGapCount": len(unique_random_actual_gaps),
        "randomSkillDamageTypeGapCount": len(unique_random_type_gaps),
        "petCastPointMissingCount": len(cast_point_missing),
        "petCastBackswingMissingCount": len(cast_backswing_missing),
        "details": {
            "missingCoreFields": missing_core_fields,
            "incompleteAttackForms": incomplete_attack_forms,
            "confirmedInvalidAttackForms": confirmed_invalid_attack_forms,
            "retainedAbilityDamageGaps": retained_damage_gaps,
            "retainedAbilityDamageTypeGaps": retained_damage_type_gaps,
            "randomSkillActualDamageGaps": list(unique_random_actual_gaps.values()),
            "randomSkillDamageTypeGaps": list(unique_random_type_gaps.values()),
            "petCastPointMissing": cast_point_missing,
            "petCastBackswingMissing": cast_backswing_missing,
        },
        "anomalies": anomalies,
    }


def read_maps(database_path: Path) -> list[dict[str, Any]]:
    connection = sqlite3.connect(database_path)
    connection.row_factory = sqlite3.Row
    try:
        return [
            dict(row)
            for row in connection.execute(
                """
                SELECT id, name, version, file_hash, deleted_at
                FROM maps
                ORDER BY created_at, id
                """
            )
        ]
    finally:
        connection.close()


def artifact_status_issue(status: Any) -> dict[str, str] | None:
    normalized = str(status or "").strip()
    if normalized == "ready":
        return None
    if normalized == "needs_review":
        return {
            "severity": "REVIEW",
            "kind": "version_needs_review",
            "value": normalized,
        }
    return {
        "severity": "FAIL",
        "kind": "version_not_ready",
        "value": normalized,
    }


def audit_version(map_row: dict[str, Any], maps_root: Path) -> dict[str, Any]:
    map_id = str(map_row["id"])
    artifacts = maps_root / map_id / "artifacts"
    version_info_path = artifacts / "version_info.json"
    if not version_info_path.exists():
        return {
            "mapId": map_id,
            "mapName": map_row["name"],
            "version": map_row["version"],
            "status": "FAIL",
            "anomalies": [{"severity": "FAIL", "kind": "missing_version_info"}],
        }

    version_info = read_json(version_info_path)
    map_sha256 = str(version_info.get("mapSha256") or "")
    anomalies: list[dict[str, Any]] = []
    if map_sha256.lower() != str(map_row.get("file_hash") or "").lower():
        anomalies.append({"severity": "FAIL", "kind": "database_artifact_hash_mismatch"})
    status_issue = artifact_status_issue(version_info.get("status"))
    if status_issue:
        anomalies.append(status_issue)

    category_specs = (
        ("hero", "hero_towers", "heroTowers"),
        ("growth", "growth_towers", "growthTowers"),
        ("classified", "classified_towers", "classifiedTowers"),
    )
    category_audits: dict[str, dict[str, Any]] = {}
    for category, folder_name, count_key in category_specs:
        audit = audit_tower_category(
            artifacts / "tower_database" / folder_name,
            category,
            map_sha256,
        )
        category_audits[category] = audit.as_dict()
        expected_count = int((version_info.get("counts") or {}).get(count_key) or 0)
        if audit.tower_count != expected_count:
            anomalies.append(
                {
                    "severity": "FAIL",
                    "kind": "tower_count_mismatch",
                    "category": category,
                    "expected": expected_count,
                    "actual": audit.tower_count,
                }
            )
        for issue in audit.anomalies:
            issue.setdefault("category", category)
        anomalies.extend(audit.anomalies)

    confirmed_damage_gaps = sum(
        int(item.get("confirmedDamageGapCount") or 0)
        for item in category_audits.values()
    )
    declared = version_info.get("completeness") or {}
    if declared.get("skillValues") and confirmed_damage_gaps:
        anomalies.append(
            {
                "severity": "FAIL",
                "kind": "declared_skill_values_complete_but_gaps_found",
                "confirmedGapCount": confirmed_damage_gaps,
            }
        )

    monster_audit = audit_monsters(
        artifacts / "monsters" / "monster_repository.json", map_sha256
    )
    expected_monsters = int((version_info.get("counts") or {}).get("monsters") or 0)
    if monster_audit.get("uniqueMonsterCount") != expected_monsters:
        anomalies.append(
            {
                "severity": "FAIL",
                "kind": "monster_count_mismatch",
                "expected": expected_monsters,
                "actual": monster_audit.get("uniqueMonsterCount"),
            }
        )
    anomalies.extend(monster_audit.get("anomalies") or [])

    return {
        "mapId": map_id,
        "mapName": map_row["name"],
        "version": map_row["version"],
        "archived": bool(map_row.get("deleted_at")),
        "sourceFile": version_info.get("sourceFile"),
        "mapSha256": map_sha256,
        "parserVersion": version_info.get("parserVersion"),
        "artifactStatus": version_info.get("status"),
        "declaredCompleteness": version_info.get("completeness") or {},
        "counts": version_info.get("counts") or {},
        "towerCategories": category_audits,
        "monsters": monster_audit,
        "status": "FAIL" if any(item["severity"] == "FAIL" for item in anomalies) else (
            "REVIEW" if anomalies else "PASS"
        ),
        "anomalies": anomalies,
    }


def aggregate(versions: list[dict[str, Any]]) -> dict[str, Any]:
    issue_occurrences: dict[tuple[str, str, str, str, str], set[str]] = defaultdict(set)
    status_counts = Counter(version.get("status") for version in versions)
    for version in versions:
        for issue in version.get("anomalies") or []:
            key = (
                str(issue.get("kind") or ""),
                str(issue.get("towerId") or issue.get("monsterId") or ""),
                str(issue.get("skillId") or issue.get("abilityId") or ""),
                str(issue.get("field") or ""),
                str(issue.get("category") or ""),
            )
            issue_occurrences[key].add(str(version.get("version") or version.get("mapId")))

    repeated = [
        {
            "kind": key[0],
            "entityId": key[1],
            "skillOrAbilityId": key[2],
            "field": key[3],
            "category": key[4],
            "versionCount": len(version_names),
            "versions": sorted(version_names),
        }
        for key, version_names in issue_occurrences.items()
    ]
    repeated.sort(
        key=lambda item: (-item["versionCount"], item["kind"], item["entityId"])
    )

    latest = versions[-1] if versions else {}
    return {
        "versionCount": len(versions),
        "statusCounts": dict(status_counts),
        "latestVersion": latest.get("version"),
        "latestMapId": latest.get("mapId"),
        "latestConfirmedTowerDamageGapCount": sum(
            int(category.get("confirmedDamageGapCount") or 0)
            for category in (latest.get("towerCategories") or {}).values()
        ),
        "latestUnresolvedTowerDamageCount": sum(
            int(category.get("missingDamageCount") or 0)
            for category in (latest.get("towerCategories") or {}).values()
        ),
        "latestKnownDamageWithScriptSourceCount": sum(
            int(category.get("knownDamageWithScriptSourceCount") or 0)
            for category in (latest.get("towerCategories") or {}).values()
        ),
        "latestKnownDamageWithoutScriptSourceCount": sum(
            int(category.get("knownDamageWithoutScriptSourceCount") or 0)
            for category in (latest.get("towerCategories") or {}).values()
        ),
        "latestMissingDamageWithScriptSourceCount": sum(
            int(category.get("missingDamageWithScriptSourceCount") or 0)
            for category in (latest.get("towerCategories") or {}).values()
        ),
        "latestMissingDamageWithoutScriptSourceCount": sum(
            int(category.get("missingDamageWithoutScriptSourceCount") or 0)
            for category in (latest.get("towerCategories") or {}).values()
        ),
        "latestMonsterRetainedAbilityDamageGapCount": int(
            (latest.get("monsters") or {}).get("retainedAbilityDamageGapCount") or 0
        ),
        "latestMonsterRandomSkillActualDamageGapCount": int(
            (latest.get("monsters") or {}).get("randomSkillActualDamageGapCount") or 0
        ),
        "latestMonsterRandomSkillDamageTypeGapCount": int(
            (latest.get("monsters") or {}).get("randomSkillDamageTypeGapCount") or 0
        ),
        "latestMonsterConfirmedInvalidAttackFormCount": int(
            (latest.get("monsters") or {}).get("confirmedInvalidAttackFormCount") or 0
        ),
        "repeatedIssues": repeated,
    }


def write_markdown(report: dict[str, Any], path: Path) -> None:
    summary = report["summary"]
    latest = report["versions"][-1] if report["versions"] else {}
    lines = [
        "# 全项目数据完整性审计",
        "",
        f"生成时间：{report['generatedAt']}",
        "",
        "## 结论",
        "",
        f"- 已检查地图版本：{summary['versionCount']} 个",
        f"- 版本状态：{json.dumps(summary['statusCounts'], ensure_ascii=False)}",
        f"- 最新版本：{summary.get('latestVersion') or '未找到'}",
        f"- 最新版本确认缺失的塔技能伤害：{summary['latestConfirmedTowerDamageGapCount']} 组",
        f"- 最新版本仍未解析的塔技能伤害：{summary['latestUnresolvedTowerDamageCount']} 组",
        f"- 怪物保留技能缺实际效果：{summary['latestMonsterRetainedAbilityDamageGapCount']} 组",
        f"- 随机技能池缺实际伤害：{summary['latestMonsterRandomSkillActualDamageGapCount']} 组",
        f"- 随机技能池缺明确伤害类型：{summary['latestMonsterRandomSkillDamageTypeGapCount']} 组",
        f"- 已确认无效的怪物攻击方案：{summary['latestMonsterConfirmedInvalidAttackFormCount']} 组",
        "",
        "说明：FAIL 表示结构、哈希或明确数值缺失；REVIEW 表示地图来源未给出足够证据，不能猜测。",
        "",
        "## 各版本概况",
        "",
        "| 版本 | 状态 | 英雄塔 | 成长塔 | 分类塔 | 怪物 | 确认缺失伤害 | 未解析伤害 |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for version in report["versions"]:
        categories = version.get("towerCategories") or {}
        confirmed = sum(
            int(item.get("confirmedDamageGapCount") or 0)
            for item in categories.values()
        )
        unresolved = sum(
            int(item.get("missingDamageCount") or 0) for item in categories.values()
        )
        lines.append(
            "| {version} | {status} | {hero} | {growth} | {classified} | {monsters} | {confirmed} | {unresolved} |".format(
                version=version.get("version"),
                status=version.get("status"),
                hero=(categories.get("hero") or {}).get("towerCount", 0),
                growth=(categories.get("growth") or {}).get("towerCount", 0),
                classified=(categories.get("classified") or {}).get("towerCount", 0),
                monsters=(version.get("monsters") or {}).get("uniqueMonsterCount", 0),
                confirmed=confirmed,
                unresolved=unresolved,
            )
        )

    lines.extend(["", "## 最新版本确认遗漏", ""])
    latest_categories = latest.get("towerCategories") or {}
    lines.append(
        "- 最新版本塔技能组：{skills}；独立能力记录：{abilities}；缺独立中文说明：{missing}".format(
            skills=sum(int(item.get("skillCount") or 0) for item in latest_categories.values()),
            abilities=sum(int(item.get("abilityCount") or 0) for item in latest_categories.values()),
            missing=sum(
                int(item.get("missingAbilityTextCount") or 0)
                for item in latest_categories.values()
            ),
        )
    )
    auxiliary_without_tooltip = sum(
        int(item.get("abilityWithoutIndependentTooltipCount") or 0)
        for item in latest_categories.values()
    )
    lines.append(
        f"- 附属状态能力没有独立按钮说明：{auxiliary_without_tooltip}；这些能力所属的玩家技能组已有中文说明，不计为中文资料缺失。"
    )
    lines.append("")
    confirmed_rows = [
        issue
        for issue in latest.get("anomalies") or []
        if issue.get("kind") == "confirmed_damage_gap"
    ]
    if confirmed_rows:
        lines.extend(
            [
                "| 分类 | 塔 | 技能 | 技能 ID | 状态 |",
                "|---|---|---|---|---|",
            ]
        )
        for issue in confirmed_rows:
            lines.append(
                f"| {issue.get('category', '')} | {issue.get('towerName')} | {issue.get('skillName')} | {issue.get('skillId')} | 实际伤害未结构化 |"
            )
    else:
        lines.append("没有确认遗漏。")

    monster = latest.get("monsters") or {}
    details = monster.get("details") or {}
    lines.extend(["", "## 怪物与宝宝技能", ""])
    lines.append(
        f"- 波次：{monster.get('waveCount', 0)}/48；怪物：{monster.get('uniqueMonsterCount', 0)}"
    )
    lines.append(
        f"- 怪物核心字段缺失：{monster.get('missingCoreFieldCount', 0)}；攻击栏字段缺失：{monster.get('incompleteAttackFormCount', 0)}；已确认无效攻击方案：{monster.get('confirmedInvalidAttackFormCount', 0)}"
    )
    lines.append(
        f"- 宝宝技能前摇缺失：{monster.get('petCastPointMissingCount', 0)}；后摇缺失：{monster.get('petCastBackswingMissingCount', 0)}"
    )
    lines.append(
        f"- 保留技能缺实际伤害效果：{monster.get('retainedAbilityDamageGapCount', 0)}；随机技能池缺明确伤害类型：{monster.get('randomSkillDamageTypeGapCount', 0)}"
    )
    for item in details.get("retainedAbilityDamageGaps") or []:
        lines.append(
            f"- 保留技能待补：{item['abilityName']}（{item['abilityId']}）"
        )
    for item in details.get("randomSkillDamageTypeGaps") or []:
        lines.append(
            f"- 伤害类型待核对：{item['abilityName']}（{item['abilityId']}）"
        )
    for item in details.get("confirmedInvalidAttackForms") or []:
        lines.append(
            f"- 已确认无效攻击方案：{item['monsterName']}（{item['monsterId']}）攻击栏{item['slot']}；{item.get('conclusion') or ''}"
        )

    lines.extend(["", "## 重复出现的问题", ""])
    for item in summary.get("repeatedIssues") or []:
        if item["versionCount"] < 2:
            continue
        lines.append(
            f"- {item['kind']}：{item['entityId']} {item['skillOrAbilityId']}，覆盖 {item['versionCount']} 个版本"
        )

    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_csv(report: dict[str, Any], path: Path) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=(
                "version",
                "map_id",
                "severity",
                "kind",
                "category",
                "entity_id",
                "entity_name",
                "skill_or_ability_id",
                "skill_or_ability_name",
                "field",
                "description",
            ),
        )
        writer.writeheader()
        for version in report["versions"]:
            for issue in version.get("anomalies") or []:
                writer.writerow(
                    {
                        "version": version.get("version"),
                        "map_id": version.get("mapId"),
                        "severity": issue.get("severity"),
                        "kind": issue.get("kind"),
                        "category": issue.get("category"),
                        "entity_id": issue.get("towerId") or issue.get("monsterId"),
                        "entity_name": issue.get("towerName") or issue.get("monsterName"),
                        "skill_or_ability_id": issue.get("skillId") or issue.get("abilityId"),
                        "skill_or_ability_name": issue.get("skillName") or issue.get("abilityName"),
                        "field": issue.get("field"),
                        "description": issue.get("description"),
                    }
                )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--database",
        type=Path,
        default=ROOT / "app_data" / "database" / "green-circle.db",
    )
    parser.add_argument(
        "--maps-root",
        type=Path,
        default=ROOT / "app_data" / "maps",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "docs" / "audits" / "project-data-latest",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    maps = read_maps(args.database)
    versions = [audit_version(item, args.maps_root) for item in maps]
    # 数据库按创建时间排列；报告展示仍按版本号自然顺序。
    versions.sort(
        key=lambda item: tuple(
            int(part) for part in re.findall(r"\d+", str(item.get("version") or ""))
        )
    )
    report = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "database": str(args.database.resolve()),
        "mapsRoot": str(args.maps_root.resolve()),
        "summary": aggregate(versions),
        "versions": versions,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "project_data_completeness.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    write_markdown(report, args.output_dir / "project_data_completeness.md")
    write_csv(report, args.output_dir / "project_data_anomalies.csv")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
