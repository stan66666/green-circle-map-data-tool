#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把塔档案整理成英雄塔、成长塔、未确认塔三套清晰输出。

这个模块不负责解析地图，只读取 extract_tower_profiles.py 已经生成的
tower_profiles_index / tower_skill_bindings / tower_skill_raw 和单塔 profile。
"""

from __future__ import annotations

import csv
import json
import shutil
from pathlib import Path
from typing import Any


TYPE_CONFIG = {
    "hero_tower": {
        "folder": "hero_towers",
        "short_type": "hero",
        "towers_csv": "hero_towers.csv",
        "towers_json": "hero_towers.json",
        "skills_csv": "hero_tower_skills.csv",
        "raw_csv": "hero_tower_raw.csv",
    },
    "growth_tower": {
        "folder": "growth_towers",
        "short_type": "growth",
        "towers_csv": "growth_towers.csv",
        "towers_json": "growth_towers.json",
        "skills_csv": "growth_tower_skills.csv",
        "raw_csv": "growth_tower_raw.csv",
    },
    "classified_tower": {
        "folder": "classified_towers",
        "short_type": "classified",
        "towers_csv": "classified_towers.csv",
        "towers_json": "classified_towers.json",
        "skills_csv": "classified_tower_skills.csv",
        "raw_csv": "classified_tower_raw.csv",
    },
    "unknown": {
        "folder": "unknown_towers",
        "short_type": "unknown",
        "towers_csv": "unknown_towers.csv",
        "towers_json": "unknown_towers.json",
    },
}


TOWER_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "life",
    "armor",
    "attack",
    "attack_type",
    "attack_interval",
    "attack_range",
    "skill_ids",
    "skill_names",
    "skill_count",
    "confidence",
    "needs_manual_review",
    "source_map",
    "parsed_at",
    "profile_path",
]


SKILL_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "levels",
    "description",
    "value_fields",
    "source_files",
    "confidence",
    "needs_manual_review",
    "source_map",
    "parsed_at",
]


RAW_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "level",
    "raw_field",
    "raw_value",
    "source_file",
    "source_line",
    "confidence",
    "source_map",
    "parsed_at",
]


def compact(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def table_path(root: Path, name: str) -> Path:
    nested = root / "tables" / name
    if nested.exists():
        return nested
    return root / name


def read_csv_rows(root: Path, name: str) -> list[dict[str, str]]:
    path = table_path(root, name)
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in columns})


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def reset_category_folders(root: Path) -> None:
    root_resolved = root.resolve()
    for config in TYPE_CONFIG.values():
        folder = (root / config["folder"]).resolve()
        try:
            folder.relative_to(root_resolved)
        except ValueError as exc:
            raise RuntimeError(f"拒绝清理非版本目录: {folder}") from exc
        if folder.exists():
            shutil.rmtree(folder)
        folder.mkdir(parents=True, exist_ok=True)


def profile_folder_from_row(root: Path, row: dict[str, str]) -> Path | None:
    raw_path = compact(row.get("profile_path"))
    if raw_path:
        path = Path(raw_path)
        if path.exists():
            return path
    tower_type = compact(row.get("tower_type"))
    folder = TYPE_CONFIG.get(tower_type, TYPE_CONFIG["unknown"])["folder"]
    tower_id = compact(row.get("tower_id"))
    tower_name = compact(row.get("tower_name"))
    base = root / "tower_profiles" / folder
    if tower_id and base.exists():
        matches = list(base.glob(f"{tower_id}_*"))
        if matches:
            return matches[0]
    if tower_name and base.exists():
        matches = list(base.glob(f"*_{tower_name}"))
        if matches:
            return matches[0]
    return None


def load_profile(root: Path, row: dict[str, str]) -> dict[str, Any]:
    folder = profile_folder_from_row(root, row)
    payload = read_json(folder / "tower_profile.json", {}) if folder else {}
    if not isinstance(payload, dict):
        payload = {}
    payload.setdefault("version", row.get("version", ""))
    payload.setdefault("tower_id", row.get("tower_id", ""))
    payload.setdefault("tower_name", row.get("tower_name", ""))
    payload.setdefault("tower_type", row.get("tower_type", "unknown"))
    payload.setdefault("classification_confidence", row.get("confidence", ""))
    payload.setdefault("needs_manual_review", compact(row.get("needs_manual_review")).lower() == "true")
    payload.setdefault("unit_data", {})
    payload.setdefault("skills", [])
    payload["_profile_path"] = str(folder) if folder else compact(row.get("profile_path"))
    return payload


def build_tower_row(profile: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    tower_type = compact(profile.get("tower_type")) or "unknown"
    config = TYPE_CONFIG.get(tower_type, TYPE_CONFIG["unknown"])
    unit_data = profile.get("unit_data") or {}
    skills = profile.get("skills") or []
    return {
        "version": compact(profile.get("version")) or compact(meta.get("version")),
        "tower_id": compact(profile.get("tower_id")),
        "tower_name": compact(profile.get("tower_name")),
        "tower_type": config["short_type"],
        "life": compact(unit_data.get("life")),
        "armor": compact(unit_data.get("armor")),
        "attack": compact(unit_data.get("attack")),
        "attack_type": compact(unit_data.get("attack_type")),
        "attack_interval": compact(unit_data.get("attack_interval")),
        "attack_range": compact(unit_data.get("attack_range")),
        "skill_ids": "; ".join(compact(skill.get("ability_id")) for skill in skills if compact(skill.get("ability_id"))),
        "skill_names": "; ".join(compact(skill.get("ability_name")) for skill in skills if compact(skill.get("ability_name"))),
        "skill_count": len(skills),
        "confidence": compact(profile.get("classification_confidence")),
        "needs_manual_review": str(bool(profile.get("needs_manual_review"))).lower(),
        "source_map": compact(meta.get("source_file")),
        "parsed_at": compact(meta.get("imported_at")),
        "profile_path": compact(profile.get("_profile_path")),
    }


def build_skill_rows(profile: dict[str, Any], meta: dict[str, Any]) -> list[dict[str, Any]]:
    tower_type = compact(profile.get("tower_type")) or "unknown"
    config = TYPE_CONFIG.get(tower_type, TYPE_CONFIG["unknown"])
    rows: list[dict[str, Any]] = []
    for skill in profile.get("skills") or []:
        rows.append(
            {
                "version": compact(profile.get("version")) or compact(meta.get("version")),
                "tower_id": compact(profile.get("tower_id")),
                "tower_name": compact(profile.get("tower_name")),
                "tower_type": config["short_type"],
                "ability_id": compact(skill.get("ability_id")),
                "ability_name": compact(skill.get("ability_name")),
                "levels": "; ".join(compact(item) for item in skill.get("levels", []) if compact(item)),
                "description": compact(skill.get("description")),
                "value_fields": json.dumps(skill.get("damage_or_value_fields", {}), ensure_ascii=False),
                "source_files": "; ".join(skill.get("source_files", []) or []),
                "confidence": compact(skill.get("confidence")),
                "needs_manual_review": str(bool(skill.get("needs_manual_review"))).lower(),
                "source_map": compact(meta.get("source_file")),
                "parsed_at": compact(meta.get("imported_at")),
            }
        )
    return rows


def raw_rows_for_type(root: Path, tower_type: str, meta: dict[str, Any]) -> list[dict[str, Any]]:
    index_rows = read_csv_rows(root, "tower_profiles_index.csv")
    type_by_id = {compact(row.get("tower_id")): compact(row.get("tower_type")) for row in index_rows}
    config = TYPE_CONFIG.get(tower_type, TYPE_CONFIG["unknown"])
    rows: list[dict[str, Any]] = []
    for row in read_csv_rows(root, "tower_skill_raw.csv"):
        tower_id = compact(row.get("tower_id"))
        if type_by_id.get(tower_id) != tower_type:
            continue
        rows.append(
            {
                "version": row.get("version", compact(meta.get("version"))),
                "tower_id": tower_id,
                "tower_name": row.get("tower_name", ""),
                "tower_type": config["short_type"],
                "ability_id": row.get("ability_id", ""),
                "ability_name": row.get("ability_name", ""),
                "level": row.get("level", ""),
                "raw_field": row.get("raw_field", ""),
                "raw_value": row.get("raw_value", ""),
                "source_file": row.get("source_file", ""),
                "source_line": row.get("source_line", ""),
                "confidence": row.get("confidence", ""),
                "source_map": compact(meta.get("source_file")),
                "parsed_at": compact(meta.get("imported_at")),
            }
        )
    return rows


def write_split_tower_data(root: Path) -> dict[str, int]:
    """从通用塔档案表生成 hero/growth/unknown 三套输出。"""
    root = Path(root)
    meta = read_json(root / "version_info.json", {})
    reset_category_folders(root)

    profiles_by_type: dict[str, list[dict[str, Any]]] = {key: [] for key in TYPE_CONFIG}
    for row in read_csv_rows(root, "tower_profiles_index.csv"):
        tower_type = compact(row.get("tower_type")) or "unknown"
        if tower_type not in TYPE_CONFIG:
            tower_type = "unknown"
        profiles_by_type[tower_type].append(load_profile(root, row))

    stats: dict[str, int] = {}
    for tower_type, config in TYPE_CONFIG.items():
        folder = root / config["folder"]
        profiles = profiles_by_type.get(tower_type, [])
        tower_rows = [build_tower_row(profile, meta) for profile in profiles]
        write_csv(folder / config["towers_csv"], tower_rows, TOWER_COLUMNS)
        write_json(folder / config["towers_json"], profiles)
        stats[config["folder"]] = len(profiles)

        if tower_type == "unknown":
            continue

        skill_rows: list[dict[str, Any]] = []
        for profile in profiles:
            skill_rows.extend(build_skill_rows(profile, meta))
        raw_rows = raw_rows_for_type(root, tower_type, meta)
        write_csv(folder / config["skills_csv"], skill_rows, SKILL_COLUMNS)
        write_csv(folder / config["raw_csv"], raw_rows, RAW_COLUMNS)
        stats[config["skills_csv"]] = len(skill_rows)
        stats[config["raw_csv"]] = len(raw_rows)

    return stats
