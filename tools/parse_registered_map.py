from __future__ import annotations

import gzip
from runtime_contract_recipe import materialize_runtime_recipe
import argparse
import hashlib
import importlib.util
import json
import os
import re
import shutil
import sys
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable


def _runtime_tool_root() -> Path:
    if getattr(sys, "frozen", False):
        bundle_root = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
        return bundle_root / "tools"
    return Path(__file__).resolve().parent


TOOL_ROOT = _runtime_tool_root()
if str(TOOL_ROOT) not in sys.path:
    sys.path.insert(0, str(TOOL_ROOT))


PARSER_VERSION = "55"
PROFILE_SCHEMA_VERSION = 4
TOWER_DATABASE_SCHEMA_VERSION = 2
COMMON_FACT_BUILDER_VERSION = "9"
from snapshot_identity import snapshot_identity, matches_identity
from coverage_ledger import CoverageLedger, CURRENT, active, observed, diagnostic, recover_interrupted
from build_source_inventory import build_source_inventory
from build_coverage_evidence import persist_text, archive_legacy_evidence, ensure_coverage
REQUIRED_RAW_FILES = (
    "war3map.j",
    "Units__AbilityData.slk",
    "Units__UnitAbilities.slk",
    "Units__UpgradeData.slk",
    "Units__CampaignUnitStrings.txt",
)
REVIEW_ABILITY_EXCLUSIONS = {
    "Aloc",
    "Avul",
    "A03C",
    "A04B",
    "A04C",
    "A04D",
    "A072",
}

Pipeline = Callable[[Path, Path, str], dict[str, Any]]


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_json(path: Path) -> dict[str, Any] | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        diagnostic("cache_json", "read_failed" if isinstance(exc, OSError) else "parse_failed", path, error=exc)
        return None
    return value if isinstance(value, dict) else None


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _load_tool(module_name: str):
    module_path = TOOL_ROOT / f"{module_name}.py"
    spec = importlib.util.spec_from_file_location(
        f"green_circle_{module_name}_{uuid.uuid4().hex}", module_path
    )
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载地图解析组件：{module_name}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    stage_functions = {
        "import_map_version": "import_map", "tower_output_layout": "write_split_tower_data",
        "build_chinese_skill_text_index": "generate_text_index", "build_raw_evidence_layer": "generate_raw_evidence_layer",
        "extract_hero_skill_panels": "generate_hero_skill_panels", "build_fact_layer": "generate_fact_layer",
        "build_player_tower_modules": "build_modules", "build_monster_repository": "build_monster_repository",
        "build_pet_repository": "build_pet_repository", "build_common_fact_layer": "build_common_fact_layer",
        "extract_update_announcement": "extract_update_announcement"}
    entry = stage_functions.get(module_name)
    if entry and hasattr(module, entry):
        original = getattr(module, entry)
        def instrumented(*args, **kwargs):
            result = observed(module_name + "." + entry, original, *args, stage="build", **kwargs)
            diagnostic(module_name + ".internal_scope", "outcome_unobserved", reason="internal_structures_not_exhaustively_instrumented")
            return result
        setattr(module, entry, instrumented)
    return module


def _copy_runtime_artifacts(version_dir: Path, artifact_root: Path) -> None:
    raw_source = version_dir / "raw"
    if raw_source.is_dir():
        shutil.copytree(raw_source, artifact_root / "raw")
    else:
        (artifact_root / "raw").mkdir(parents=True, exist_ok=True)


def runtime_completeness(
    player_report: dict[str, Any],
    monster_report: dict[str, Any],
    raw_names: set[str],
) -> dict[str, bool]:
    """只用版本内核心数据决定能否对比；后期新增的扩展玩法不阻塞旧地图。"""

    monster_core_complete = (
        bool(monster_report.get("allWaveNumbersPresent"))
        and int(monster_report.get("uniqueMonsterCount", 0)) > 0
        and not monster_report.get("unknownNameMonsterIds")
        and not monster_report.get("missingBalanceMonsterIds")
        and bool(monster_report.get("generatedFromFreshUnpack"))
    )
    return {
        "towerInventory": bool(player_report.get("hero_tower_count"))
        and bool(player_report.get("growth_tower_count")),
        "skillText": "Units__CampaignUnitStrings.txt" in raw_names,
        "skillValues": all(name in raw_names for name in REQUIRED_RAW_FILES),
        "monsterData": monster_core_complete,
    }


def _catalog_unit_strings(unit_id: str, catalog: dict[str, Any]) -> dict[str, str]:
    strings = catalog.get("strings") or {}
    if isinstance(strings.get(unit_id), dict):
        return strings[unit_id]
    name_key = str((catalog.get("ui") or {}).get(unit_id, {}).get("name", ""))
    value = strings.get(name_key)
    return value if isinstance(value, dict) else {}


def _catalog_unit_name(unit_id: str, catalog: dict[str, Any]) -> str:
    strings = _catalog_unit_strings(unit_id, catalog)
    ui = (catalog.get("ui") or {}).get(unit_id, {})
    return str(strings.get("Name") or ui.get("name") or unit_id).strip()


def _known_tower_unit_ids(
    profiles: dict[str, Any], catalog: dict[str, Any]
) -> set[str]:
    known = {
        str(tower.get("tower_id", "")).strip()
        for category in ("hero_towers", "growth_towers", "classified_towers")
        for tower in profiles.get(category) or []
        if str(tower.get("tower_id", "")).strip()
    }
    queue = list(known)
    while queue:
        unit_id = queue.pop(0)
        upgrades = str(_catalog_unit_strings(unit_id, catalog).get("Upgrade", ""))
        for upgrade_id in (item.strip() for item in upgrades.split(",")):
            if upgrade_id and upgrade_id not in known:
                known.add(upgrade_id)
                queue.append(upgrade_id)
    hero_combat_units = catalog.get("hero_combat_units") or {}
    for tower_id in tuple(known):
        known.update(str(item) for item in hero_combat_units.get(tower_id, []) if item)
    known_combat_units = {
        str(item)
        for tower_id, items in hero_combat_units.items()
        if str(tower_id) in known
        for item in items
        if item
    }
    for tower_id, items in hero_combat_units.items():
        if any(str(item) in known_combat_units for item in items):
            known.add(str(tower_id))
    return known


def _canonical_tower_name(value: str) -> str:
    text = re.sub(r"\|c[0-9A-Fa-f]{8}|\|r", "", value).strip()
    text = re.sub(r"^[（(\[][^）)\]]+[）)\]]", "", text).strip()
    text = re.sub(
        r"(?:\s*[（(]?(?:等级)?\s*(?:\d+|MAX|满级)[）)]?)$", "", text, flags=re.I
    ).strip()
    return text


def _rawcode_from_literal(value: str) -> str:
    try:
        return bytes.fromhex(value.removeprefix("$")).decode("latin1")
    except (ValueError, UnicodeDecodeError):
        return ""


def _script_unit_lines(script_text: str) -> dict[str, list[int]]:
    result: dict[str, list[int]] = {}
    for line_number, line in enumerate(script_text.splitlines(), start=1):
        for literal in re.findall(r"\$[0-9A-Fa-f]{8}", line):
            unit_id = _rawcode_from_literal(literal)
            if re.fullmatch(r"[A-Za-z0-9]{4}", unit_id):
                result.setdefault(unit_id, []).append(line_number)
    return result


def _split_call_arguments(value: str) -> list[str]:
    arguments: list[str] = []
    start = 0
    depth = 0
    in_string = False
    escaped = False
    for index, char in enumerate(value):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char in "([":
            depth += 1
        elif char in ")]":
            depth = max(0, depth - 1)
        elif char == "," and depth == 0:
            arguments.append(value[start:index].strip())
            start = index + 1
    arguments.append(value[start:].strip())
    return arguments


def _enemy_spawn_unit_lines(script_text: str) -> dict[str, list[int]]:
    supported_wave_calls = {"CreateNUnitsAtLoc", "CreateNUnitsAtLocFacingLocBJ"}
    result: dict[str, list[int]] = {}
    for line_number, line in enumerate(script_text.splitlines(), start=1):
        match = re.fullmatch(
            r"\s*call\s+([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)\s*", line
        )
        if not match or match.group(1) in supported_wave_calls:
            continue
        arguments = _split_call_arguments(match.group(2))
        if "Player(11)" not in arguments:
            continue
        for argument in arguments:
            if not re.fullmatch(r"\$[0-9A-Fa-f]{8}", argument):
                continue
            unit_id = _rawcode_from_literal(argument)
            if re.fullmatch(r"[A-Za-z0-9]{4}", unit_id):
                result.setdefault(unit_id, []).append(line_number)
    return result


def collect_unknown_content_review(
    profiles: dict[str, Any],
    catalog: dict[str, Any],
    monster_report: dict[str, Any],
) -> dict[str, Any]:
    """保留疑似新增内容；它们需要确认，但不会阻断已知数据的生成。"""

    known_units = _known_tower_unit_ids(profiles, catalog)
    known_monster_ids = {
        str(item).strip()
        for item in monster_report.get("knownMonsterIds") or []
        if str(item).strip()
    }
    script_text = str(catalog.get("script_text") or "")
    script_unit_lines = _script_unit_lines(script_text)
    enemy_spawn_lines = _enemy_spawn_unit_lines(script_text)
    hero_candidates = {
        str(unit_id)
        for unit_id in (catalog.get("hero_combat_units") or {})
        if str(unit_id) not in known_units
    }
    tower_candidates: dict[str, set[str]] = {
        unit_id: {"脚本发现新的英雄塔建造链路"} for unit_id in hero_candidates
    }
    unit_abilities = catalog.get("unit_abilities") or {}
    for unit_id, fields in unit_abilities.items():
        unit_id = str(unit_id)
        if unit_id in known_units or unit_id in known_monster_ids:
            continue
        if (
            unit_id in script_unit_lines
            and unit_id[:1].islower()
            and str(fields.get("heroAbilList") or "").strip()
        ):
            tower_candidates.setdefault(unit_id, set()).add(
                "单位携带英雄技能列表，但不在已识别英雄塔清单"
            )
    known_names = {
        _canonical_tower_name(str(tower.get("tower_name") or ""))
        for category in ("hero_towers", "growth_towers", "classified_towers")
        for tower in profiles.get(category) or []
        if str(tower.get("tower_name") or "").strip()
    }
    known_names |= {f"{name}塔" for name in tuple(known_names) if not name.endswith("塔")}
    for unit_id in (catalog.get("ui") or {}):
        unit_id = str(unit_id)
        if unit_id in known_units:
            continue
        name = _catalog_unit_name(unit_id, catalog)
        normalized_name = _canonical_tower_name(name)
        instruction = re.search(r"不能|只能|拥有|建造|选择|要求", normalized_name)
        if (
            normalized_name.endswith("塔")
            and normalized_name not in known_names
            and not instruction
        ):
            tower_candidates.setdefault(unit_id, set()).add("单位名称符合塔单位特征")

    ability_texts = catalog.get("ability_texts") or {}
    ability_data = catalog.get("ability_data") or {}
    unresolved_abilities: dict[str, dict[str, Any]] = {}

    def record_unresolved_ability(ability_id: str, unit_id: str) -> None:
        text_fields = ability_texts.get(ability_id, {})
        unresolved_abilities.setdefault(
            ability_id,
            {
                "abilityId": ability_id,
                "name": str(
                    text_fields.get("Tip")
                    or text_fields.get("tip")
                    or text_fields.get("Name")
                    or "技能中文名称未找到"
                ),
                "description": str(
                    text_fields.get("Ubertip")
                    or text_fields.get("ubertip")
                    or text_fields.get("Description")
                    or "技能中文说明未找到"
                ),
                "attachedUnitIds": [unit_id],
                "sourceFiles": [
                    "Units__UnitAbilities.slk",
                    "Units__AbilityData.slk",
                    "Units__*AbilityStrings.txt",
                ],
                "rawFields": ability_data.get(ability_id, {}),
                "needsManualReview": True,
            },
        )
        attached = unresolved_abilities[ability_id]["attachedUnitIds"]
        if unit_id not in attached:
            attached.append(unit_id)

    potential_towers: list[dict[str, Any]] = []
    for unit_id, reasons in sorted(tower_candidates.items()):
        attached_unit_ids = [unit_id]
        attached_unit_ids.extend(
            str(item)
            for item in (catalog.get("hero_combat_units") or {}).get(unit_id, [])
            if item
        )
        ability_ids: list[str] = []
        for attached_id in attached_unit_ids:
            attached_fields = unit_abilities.get(attached_id, {})
            attached_abilities = ",".join(
                str(attached_fields.get(field) or "")
                for field in ("abilList", "heroAbilList")
            )
            for ability_id in attached_abilities.split(","):
                ability_id = ability_id.strip()
                if (
                    ability_id.startswith("A")
                    and ability_id not in REVIEW_ABILITY_EXCLUSIONS
                    and ability_id not in ability_ids
                ):
                    ability_ids.append(ability_id)
        potential_towers.append(
            {
                "unitId": unit_id,
                "name": _catalog_unit_name(unit_id, catalog),
                "detectionReasons": sorted(reasons),
                "abilityIds": ability_ids,
                "sourceFiles": [
                    "Units__UnitUI.slk",
                    "Units__UnitBalance.slk",
                    "Units__UnitWeapons.slk",
                    "Units__UnitAbilities.slk",
                    *( ["war3map.j"] if unit_id in script_unit_lines else [] ),
                ],
                "rawFields": {
                    "unitUI": (catalog.get("ui") or {}).get(unit_id, {}),
                    "unitBalance": (catalog.get("balance") or {}).get(unit_id, {}),
                    "unitWeapons": (catalog.get("weapons") or {}).get(unit_id, {}),
                    "unitAbilities": unit_abilities.get(unit_id, {}),
                },
                "needsManualReview": True,
                "sourceLines": script_unit_lines.get(unit_id, []),
            }
        )
        for ability_id in ability_ids:
            record_unresolved_ability(ability_id, unit_id)

    for category in ("hero_towers", "growth_towers", "classified_towers"):
        for tower in profiles.get(category) or []:
            for skill in tower.get("skills") or []:
                name = str(skill.get("name") or "")
                descriptions = [str(item).strip() for item in skill.get("descriptions") or []]
                if not name.startswith("未找到技能名称") and any(descriptions):
                    continue
                ability_id = str(skill.get("skill_key") or "").strip()
                if not ability_id:
                    continue
                unresolved_abilities.setdefault(
                    ability_id,
                    {
                        "abilityId": ability_id,
                        "name": name or "技能中文名称未找到",
                        "description": "；".join(item for item in descriptions if item)
                        or "技能中文说明未找到",
                        "attachedUnitIds": [str(tower.get("tower_id") or "")],
                        "sourceFiles": [
                            "player_profiles/player_profiles.json",
                            "Units__*AbilityStrings.txt",
                        ],
                        "rawFields": ability_data.get(ability_id, {}),
                        "needsManualReview": True,
                    },
                )

    monster_names = monster_report.get("monsterNames") or {}
    unresolved_monster_ids = {
        *[str(item) for item in monster_report.get("unknownNameMonsterIds") or []],
        *[str(item) for item in monster_report.get("missingBalanceMonsterIds") or []],
    }
    fallback_enemy_spawns = {
        unit_id
        for unit_id in enemy_spawn_lines
        if unit_id not in known_units
        and unit_id not in known_monster_ids
        and unit_id not in tower_candidates
        and unit_id in {
            *(catalog.get("ui") or {}),
            *(catalog.get("balance") or {}),
            *(catalog.get("weapons") or {}),
            *unit_abilities,
        }
    }
    unresolved_monster_ids.update(fallback_enemy_spawns)
    unresolved_monsters = []
    for monster_id in sorted(unresolved_monster_ids):
        reasons = []
        if monster_id in (monster_report.get("unknownNameMonsterIds") or []):
            reasons.append("中文名称未识别")
        if monster_id in (monster_report.get("missingBalanceMonsterIds") or []):
            reasons.append("生命或护甲等核心字段缺失")
        if monster_id in fallback_enemy_spawns:
            reasons.append("脚本使用敌方玩家生成，但当前波次链路未识别")
        name = str(monster_names.get(monster_id) or _catalog_unit_name(monster_id, catalog))
        unresolved_monsters.append(
            {
                "monsterId": monster_id,
                "name": name if name and name != monster_id else "怪物中文名称未找到",
                "reviewReasons": reasons,
                "sourceFiles": [
                    "war3map.j",
                    "Units__UnitUI.slk",
                    "Units__UnitBalance.slk",
                ],
                "needsManualReview": True,
                "sourceLines": enemy_spawn_lines.get(monster_id, []),
                "rawFields": {
                    "unitUI": (catalog.get("ui") or {}).get(monster_id, {}),
                    "unitBalance": (catalog.get("balance") or {}).get(monster_id, {}),
                    "unitWeapons": (catalog.get("weapons") or {}).get(monster_id, {}),
                    "unitAbilities": unit_abilities.get(monster_id, {}),
                },
            }
        )
        monster_fields = unit_abilities.get(monster_id, {})
        monster_abilities = ",".join(
            str(monster_fields.get(field) or "")
            for field in ("abilList", "heroAbilList")
        )
        for ability_id in monster_abilities.split(","):
            ability_id = ability_id.strip()
            if ability_id.startswith("A") and ability_id not in REVIEW_ABILITY_EXCLUSIONS:
                record_unresolved_ability(ability_id, monster_id)

    summary = {
        "potentialTowerCount": len(potential_towers),
        "unresolvedMonsterCount": len(unresolved_monsters),
        "unresolvedAbilityCount": len(unresolved_abilities),
    }
    return {
        "schemaVersion": 1,
        "needsReview": any(summary.values()),
        "summary": summary,
        "potentialTowers": potential_towers,
        "unresolvedMonsters": unresolved_monsters,
        "unresolvedAbilities": list(unresolved_abilities.values()),
        "notes": "这些内容来自当前地图原始文件，尚未擅自归类；已知塔、怪物和技能仍正常生成。",
    }


def build_unknown_content_review(
    version_dir: Path,
    artifact_root: Path,
    player_modules: Any,
    monster_report: dict[str, Any],
) -> dict[str, Any]:
    profiles = read_json(artifact_root / "player_profiles" / "player_profiles.json") or {}
    catalog = player_modules.load_unit_catalog(version_dir)
    raw_dir = version_dir / "raw"
    catalog["ability_texts"] = catalog["analyzer"].merge_txt_sections(
        sorted(raw_dir.glob("Units__*AbilityStrings.txt"))
    )
    repository = read_json(artifact_root / "monsters" / "monster_repository.json") or {}
    monster_names: dict[str, str] = {}
    known_monster_ids: set[str] = set()
    for wave in repository.get("waves") or []:
        for monster in wave.get("candidates") or []:
            monster_id = str(monster.get("monsterId") or monster.get("unitId") or "")
            if monster_id:
                known_monster_ids.add(monster_id)
                monster_names.setdefault(monster_id, str(monster.get("name") or ""))
    review_input = dict(monster_report)
    review_input["monsterNames"] = monster_names
    review_input["knownMonsterIds"] = sorted(known_monster_ids)
    review = collect_unknown_content_review(profiles, catalog, review_input)
    write_json(artifact_root / "audit" / "unknown_content.json", review)
    return review


def run_extraction_pipeline(
    map_path: Path,
    artifact_root: Path,
    expected_sha256: str,
    map_version: str = "",
) -> dict[str, Any]:
    importer = _load_tool("import_map_version")
    output_layout = _load_tool("tower_output_layout")
    text_index = _load_tool("build_chinese_skill_text_index")
    raw_evidence = _load_tool("build_raw_evidence_layer")
    hero_panels = _load_tool("extract_hero_skill_panels")
    fact_layer = _load_tool("build_fact_layer")
    player_modules = _load_tool("build_player_tower_modules")
    monster_repository = _load_tool("build_monster_repository")
    pet_repository = _load_tool("build_pet_repository")
    common_fact_layer = _load_tool("build_common_fact_layer")
    announcement_extractor = _load_tool("extract_update_announcement")

    working_root = artifact_root.parent / "working"
    metadata = importer.import_map(map_path, working_root, expected_sha256)
    version_dir = working_root / "versions" / str(metadata["version"])
    if not version_dir.is_dir():
        raise RuntimeError("地图解包完成，但没有找到对应的版本目录")

    layout_report = output_layout.write_split_tower_data(version_dir)
    text_report = text_index.generate_text_index(version_dir)
    evidence_report = raw_evidence.generate_raw_evidence_layer(version_dir)
    if CURRENT.get():
        CURRENT.get().call("persist_legacy_evidence", archive_legacy_evidence, CURRENT.get(), version_dir, stage="build")
    hero_report = hero_panels.generate_hero_skill_panels(version_dir)
    hero_specs = fact_layer.hero_tower_specs_from_table(version_dir)
    fact_report = fact_layer.generate_fact_layer(
        version_dir,
        hero_specs,
        output_dir=version_dir / "tower_database" / "all_hero_fact_layer",
        scope=fact_layer.ALL_HERO_SCOPE,
        profile_dir_name="profiles",
    )

    player_root = artifact_root / "player_profiles"
    player_report = player_modules.build_modules(
        version_dir,
        map_path,
        player_root,
        artifact_root / "tower_database",
        map_version,
    )
    monster_report = monster_repository.build_monster_repository(
        version_dir,
        expected_sha256,
        artifact_root / "monsters",
    )
    pet_report = pet_repository.build_pet_repository(
        version_dir,
        expected_sha256,
        artifact_root / "pets",
    )
    common_fact_report = common_fact_layer.build_common_fact_layer(
        artifact_root,
        expected_sha256,
        artifact_root / "common_facts",
    )
    _copy_runtime_artifacts(version_dir, artifact_root)
    announcement_report = announcement_extractor.extract_update_announcement(
        artifact_root / "raw",
        expected_sha256,
        artifact_root / "announcements" / "update_announcement.json",
    )
    review_report = build_unknown_content_review(
        version_dir,
        artifact_root,
        player_modules,
        monster_report,
    )

    raw_names = {path.name for path in (artifact_root / "raw").glob("*") if path.is_file()}
    completeness = runtime_completeness(player_report, monster_report, raw_names)
    completeness["factCoverage"] = bool(
        common_fact_report.get("coverageComplete")
    )
    report = {
        "hero_tower_count": int(player_report.get("hero_tower_count", 0)),
        "growth_tower_count": int(player_report.get("growth_tower_count", 0)),
        "classified_tower_count": int(player_report.get("classified_tower_count", 0)),
        "skill_count": int(player_report.get("skill_count", 0)),
        "monster_count": int(monster_report.get("uniqueMonsterCount", 0)),
        "pet_count": int(pet_report.get("petCount", 0)),
        "wave_count": len(monster_report.get("waveNumbers", [])),
        "announcement_entry_count": int(announcement_report.get("entryCount", 0)),
        "completeness": completeness,
        "review": review_report,
        "pipeline": {
            "import": metadata,
            "towerLayout": layout_report,
            "textIndex": text_report,
            "rawEvidence": evidence_report,
            "heroPanels": hero_report,
            "factLayer": fact_report,
            "playerProfiles": player_report,
            "monsterRepository": monster_report,
            "petRepository": pet_report,
            "commonFactLayer": common_fact_report,
            "updateAnnouncement": announcement_report,
            "unknownContent": review_report,
        },
    }
    write_json(artifact_root / "audit" / "pipeline_report.json", report)
    return report


def _profile_ids(rows: Any, category: str) -> list[str]:
    if not isinstance(rows, list):
        raise ValueError(f"{category}塔档案格式无效")
    ids: list[str] = []
    for row in rows:
        if not isinstance(row, dict) or not str(row.get("tower_id", "")).strip():
            raise ValueError(f"{category}塔存在缺少稳定身份的记录")
        ids.append(str(row["tower_id"]).strip())
    if len(ids) != len(set(ids)):
        raise ValueError(f"{category}塔存在重复稳定身份")
    return ids


def _audit_tower_database(
    artifact_root: Path,
    expected_sha256: str,
    hero_ids: list[str],
    growth_ids: list[str],
    classified_ids: list[str],
) -> None:
    database_root = artifact_root / "tower_database"
    index = read_json(database_root / "index.json")
    if index is None or index.get("schema_version") != TOWER_DATABASE_SCHEMA_VERSION:
        raise ValueError("塔数据仓库索引缺失或格式无效")
    if index.get("map_sha256") != expected_sha256:
        raise ValueError("塔数据仓库对应的地图 SHA-256 不一致")

    for category, index_key, expected_ids in (
        ("hero", "hero_towers", hero_ids),
        ("growth", "growth_towers", growth_ids),
        ("classified", "classified_towers", classified_ids),
    ):
        rows = index.get(index_key)
        if rows is None and not expected_ids:
            continue
        if not isinstance(rows, list):
            raise ValueError("塔数据仓库清单格式无效")
        actual_ids: list[str] = []
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError("塔数据仓库模块索引格式无效")
            tower_id = str(row.get("tower_id", "")).strip()
            relative = Path(str(row.get("path", "")))
            if (
                not tower_id
                or relative.is_absolute()
                or ".." in relative.parts
                or relative.suffix.lower() != ".json"
            ):
                raise ValueError("塔数据仓库模块路径无效")
            module_path = database_root / relative
            if not module_path.is_file() or file_sha256(module_path) != row.get("sha256"):
                raise ValueError("塔数据仓库模块缺失或内容校验失败")
            module = read_json(module_path)
            tower = module.get("tower") if module else None
            if (
                module is None
                or module.get("schema_version") != TOWER_DATABASE_SCHEMA_VERSION
                or module.get("map_sha256") != expected_sha256
                or module.get("category") != category
                or not isinstance(tower, dict)
                or str(tower.get("tower_id", "")) != tower_id
                or not isinstance(module.get("skills"), list)
            ):
                raise ValueError("塔数据仓库模块结构或身份不一致")
            for skill in module.get("skills") or []:
                if not isinstance(skill, dict):
                    raise ValueError("塔数据仓库技能结构无效")
                review_notes = skill.get("review_notes") or []
                if skill.get("needs_manual_review") and not any(
                    str(note).strip() for note in review_notes
                ):
                    raise ValueError("塔技能标记为需要人工核对，但缺少具体核对原因")
            actual_ids.append(tower_id)
        if actual_ids != expected_ids:
            raise ValueError("塔数据仓库与玩家塔清单不一致")


def audit_artifact(
    artifact_root: Path, expected_sha256: str, pipeline_report: dict[str, Any]
) -> dict[str, Any]:
    for folder in (
        "raw",
        "player_profiles",
        "tower_database",
        "monsters",
        "pets",
        "announcements",
        "audit",
    ):
        if not (artifact_root / folder).is_dir():
            raise ValueError(f"解析工件缺少目录：{folder}")

    profile_path = artifact_root / "player_profiles" / "player_profiles.json"
    profiles = read_json(profile_path)
    if profiles is None:
        raise ValueError("玩家塔档案缺失或格式无效")
    if profiles.get("map_sha256") != expected_sha256:
        raise ValueError("玩家塔档案对应的地图 SHA-256 不一致")

    comparison_path = artifact_root / "player_profiles" / "comparison_evidence.json"
    comparison_evidence = read_json(comparison_path)
    if comparison_evidence is None:
        raise ValueError("实际地图对比证据缺失或格式无效")
    if comparison_evidence.get("map_sha256") != expected_sha256:
        raise ValueError("实际地图对比证据对应的地图 SHA-256 不一致")

    monster_path = artifact_root / "monsters" / "monster_repository.json"
    monster_repository = read_json(monster_path)
    if monster_repository is None:
        raise ValueError("怪物数据仓库缺失或格式无效")
    if monster_repository.get("mapSha256") != expected_sha256:
        raise ValueError("怪物数据仓库对应的地图 SHA-256 不一致")
    if monster_repository.get("generatedFrom") != "fresh_map_unpack":
        raise ValueError("怪物数据不是从本次地图解包结果生成")

    pet_path = artifact_root / "pets" / "pet_repository.json"
    pet_repository = read_json(pet_path)
    if pet_repository is None:
        raise ValueError("宠物数据仓库缺失或格式无效")
    if pet_repository.get("mapSha256") != expected_sha256:
        raise ValueError("宠物数据仓库对应的地图 SHA-256 不一致")
    if (
        pet_repository.get("schemaVersion") != 2
        or pet_repository.get("generatedFrom") != "fresh_map_unpack"
        or not isinstance(pet_repository.get("pets"), list)
    ):
        raise ValueError("宠物数据仓库结构无效")

    common_fact_report = (
        (pipeline_report.get("pipeline") or {}).get("commonFactLayer")
        if isinstance(pipeline_report.get("pipeline"), dict)
        else None
    )
    if common_fact_report is not None:
        common_fact_tool = _load_tool("build_common_fact_layer")
        common_root = artifact_root / "common_facts"
        common_manifest = read_json(common_root / "manifest.json")
        graph_path = common_root / "common_fact_layer.json.gz"
        if common_manifest is None or not graph_path.is_file():
            raise ValueError("公共事实层工件缺失或格式无效")
        if common_manifest.get("mapSha256") != expected_sha256:
            raise ValueError("公共事实层对应的地图 SHA-256 不一致")
        if common_manifest.get("graphFile") != graph_path.name:
            raise ValueError("公共事实层压缩图路径无效")
        if common_manifest.get("archiveSha256") != file_sha256(graph_path):
            raise ValueError("公共事实层压缩图内容校验失败")
        common_document = common_fact_tool.read_gzip_json(graph_path)
        common_fact_tool.validate_document(common_document, expected_sha256)
        graph_sha256 = hashlib.sha256(
            common_fact_tool.canonical_json(common_document).encode("utf-8")
        ).hexdigest()
        if common_manifest.get("graphSha256") != graph_sha256:
            raise ValueError("公共事实层解压内容校验失败")
        if not common_manifest.get("sourceCoverageComplete"):
            raise ValueError("公共事实层存在未交代的源工件")

    announcement_path = artifact_root / "announcements" / "update_announcement.json"
    announcement = read_json(announcement_path)
    if announcement is None:
        raise ValueError("更新公告工件缺失或格式无效")
    if announcement.get("mapSha256") != expected_sha256:
        raise ValueError("更新公告工件对应的地图 SHA-256 不一致")
    if (
        announcement.get("schemaVersion") != 1
        or announcement.get("sourceFile") != "war3map.w3i"
        or announcement.get("sourceField") != "loadingScreenText"
        or not isinstance(announcement.get("noticeFound"), bool)
        or not isinstance(announcement.get("entries"), list)
    ):
        raise ValueError("更新公告工件结构无效")
    if any(
        not isinstance(entry, dict)
        or not isinstance(entry.get("index"), int)
        or not str(entry.get("text", "")).strip()
        for entry in announcement["entries"]
    ):
        raise ValueError("更新公告条目结构无效")

    hero_ids = _profile_ids(profiles.get("hero_towers"), "英雄")
    growth_ids = _profile_ids(profiles.get("growth_towers"), "成长")
    classified_ids = _profile_ids(profiles.get("classified_towers", []), "分类")
    evidence_hero_ids = _profile_ids(
        [
            {"tower_id": item.get("tower_key"), **item}
            for item in comparison_evidence.get("hero_towers", [])
            if isinstance(item, dict)
        ],
        "实际证据英雄",
    )
    evidence_growth_ids = _profile_ids(
        [
            {"tower_id": item.get("tower_key"), **item}
            for item in comparison_evidence.get("growth_towers", [])
            if isinstance(item, dict)
        ],
        "实际证据成长",
    )
    evidence_classified_ids = _profile_ids(
        [
            {"tower_id": item.get("tower_key"), **item}
            for item in comparison_evidence.get("classified_towers", [])
            if isinstance(item, dict)
        ],
        "实际证据分类",
    )
    if (
        evidence_hero_ids != hero_ids
        or evidence_growth_ids != growth_ids
        or evidence_classified_ids != classified_ids
    ):
        raise ValueError("实际地图对比证据与玩家塔档案清单不一致")
    _audit_tower_database(
        artifact_root,
        expected_sha256,
        hero_ids,
        growth_ids,
        classified_ids,
    )
    if "h02S" in hero_ids:
        raise ValueError("剑圣只能归入成长塔，不能出现在英雄塔工件中")

    expected_hero_count = int(pipeline_report.get("hero_tower_count", len(hero_ids)))
    expected_growth_count = int(
        pipeline_report.get("growth_tower_count", len(growth_ids))
    )
    expected_classified_count = int(
        pipeline_report.get("classified_tower_count", len(classified_ids))
    )
    if (
        len(hero_ids) != expected_hero_count
        or len(growth_ids) != expected_growth_count
        or len(classified_ids) != expected_classified_count
    ):
        raise ValueError("玩家塔档案数量与解析报告不一致")

    if not hero_ids or not growth_ids:
        pipeline_report.setdefault("completeness", {})["towerInventory"] = False

    completeness = pipeline_report.get("completeness")
    if not isinstance(completeness, dict):
        completeness = {
            "towerInventory": False,
            "skillText": False,
            "skillValues": False,
            "monsterData": False,
        }
    audit_completeness = {
        "towerInventory": bool(completeness.get("towerInventory")),
        "skillText": bool(completeness.get("skillText")),
        "skillValues": bool(completeness.get("skillValues")),
        "monsterData": bool(completeness.get("monsterData")),
    }
    if "factCoverage" in completeness:
        audit_completeness["factCoverage"] = bool(
            completeness.get("factCoverage")
        )
    audit = {
        "heroTowerCount": len(hero_ids),
        "growthTowerCount": len(growth_ids),
        "classifiedTowerCount": len(classified_ids),
        "skillCount": int(pipeline_report.get("skill_count", 0)),
        "monsterCount": int(pipeline_report.get("monster_count", 0)),
        "waveCount": int(pipeline_report.get("wave_count", 0)),
        "announcementEntryCount": len(announcement["entries"]),
        "swordMasterInHero": False,
        "duplicateHeroTowerIds": 0,
        "duplicateGrowthTowerIds": 0,
        "completeness": audit_completeness,
    }
    write_json(artifact_root / "audit" / "integrity.json", audit)
    return audit


def _cache_matches(
    manifest: dict[str, Any] | None,
    map_id: str,
    expected_sha256: str,
    parser_version: str,
    profile_schema_version: int,
    common_fact_builder_version: str | None = None,
    expected_identity: dict | None = None,
) -> bool:
    return bool(
        manifest
        and manifest.get("status") in {"ready", "needs_review"}
        and manifest.get("mapId") == map_id
        and manifest.get("mapSha256") == expected_sha256
        and manifest.get("parserVersion") == parser_version
        and manifest.get("profileSchemaVersion") == profile_schema_version
        and (expected_identity is None or matches_identity(manifest.get("snapshotIdentity"), expected_identity))
        and (
            common_fact_builder_version is None
            or manifest.get("commonFactBuilderVersion") == common_fact_builder_version
        )
    )


def _atomic_copy_file(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.parent / f".{target.name}.publish-{uuid.uuid4().hex}"
    try:
        shutil.copy2(source, temporary)
        os.replace(temporary, target)
    finally:
        if temporary.exists():
            temporary.unlink()


def _replace_tree_in_place(source: Path, target: Path, backup: Path) -> None:
    shutil.copytree(target, backup, ignore=shutil.ignore_patterns("coverage"))
    source_files = {path.relative_to(source) for path in source.rglob("*") if path.is_file() and path.relative_to(source).parts[0] != "coverage"}
    target_files = {path.relative_to(target) for path in target.rglob("*") if path.is_file() and path.relative_to(target).parts[0] != "coverage"}
    ordered = sorted(
        source_files,
        key=lambda relative: (
            relative.name in {"manifest.json", "version_info.json"},
            relative.as_posix(),
        ),
    )
    try:
        for relative in ordered:
            _atomic_copy_file(source / relative, target / relative)
        for relative in sorted(target_files - source_files, reverse=True):
            (target / relative).unlink()
        for directory in sorted(
            (path for path in target.rglob("*") if path.is_dir() and path.relative_to(target).parts[0] != "coverage"),
            key=lambda path: len(path.parts),
            reverse=True,
        ):
            try:
                directory.rmdir()
            except OSError:
                pass
    except BaseException:
        backup_files = {
            path.relative_to(backup) for path in backup.rglob("*") if path.is_file()
        }
        current_files = {
            path.relative_to(target) for path in target.rglob("*") if path.is_file() and path.relative_to(target).parts[0] != "coverage"
        }
        for relative in backup_files:
            _atomic_copy_file(backup / relative, target / relative)
        for relative in current_files - backup_files:
            (target / relative).unlink(missing_ok=True)
        raise


def _publish_artifact(staged_artifact: Path, final_artifact: Path) -> None:
    backup = final_artifact.parent / f".artifacts-backup-{uuid.uuid4().hex}"
    had_previous = final_artifact.exists()
    if had_previous:
        try:
            _replace_tree_in_place(staged_artifact, final_artifact, backup)
        finally:
            if backup.exists():
                shutil.rmtree(backup)
        return
    publication = final_artifact.parent / f".artifacts-publish-{uuid.uuid4().hex}"
    try:
        # A moved Windows temp tree retains its private ACL. Create the published
        # tree under the repository so it inherits the repository permissions.
        shutil.copytree(staged_artifact, publication)
        os.replace(publication, final_artifact)
    finally:
        if publication.exists():
            shutil.rmtree(publication)


def _parse_registered_map_business(
    map_path: Path,
    output_directory: Path,
    expected_sha256: str,
    map_id: str,
    *,
    parser_version: str = PARSER_VERSION,
    profile_schema_version: int = PROFILE_SCHEMA_VERSION,
    map_version: str = "",
    force: bool = False,
    pipeline: Pipeline = run_extraction_pipeline,
    now: Callable[[], str] | None = None,
) -> dict[str, Any]:
    map_path = Path(map_path).resolve()
    output_directory = Path(output_directory).resolve()
    if not map_path.is_file():
        raise FileNotFoundError(f"地图文件不存在：{map_path}")
    actual_sha256 = file_sha256(map_path)
    if actual_sha256.lower() != expected_sha256.lower():
        raise ValueError(
            "地图 SHA-256 与登记记录不一致，请重新添加这张地图"
        )

    output_directory.mkdir(parents=True, exist_ok=True)
    final_artifact = output_directory / "artifacts"
    cache_path = final_artifact / "manifest.json"
    if not cache_path.exists():
        diagnostic("cache_json", "not_attempted", reason="cache_manifest_absent")
        current_manifest = None
    else:
        current_manifest = read_json(cache_path)
    identity = snapshot_identity(actual_sha256)
    identity["parserVersion"] = parser_version
    identity["parserConfigVersion"] = str(profile_schema_version)
    if not force and _cache_matches(
        current_manifest,
        map_id,
        actual_sha256,
        parser_version,
        profile_schema_version,
        COMMON_FACT_BUILDER_VERSION if pipeline is run_extraction_pipeline else None,
        identity,
    ):
        return {"cache_hit": True, "manifest": current_manifest}

    staging_root = Path(
        tempfile.mkdtemp(prefix="gcp-", dir=tempfile.gettempdir())
    )
    staged_artifact = staging_root / "artifacts"
    staged_artifact.mkdir(parents=True)
    try:
        pipeline_report = (
            pipeline(
                map_path,
                staged_artifact,
                actual_sha256,
                map_version=map_version,
            )
            if pipeline is run_extraction_pipeline
            else pipeline(map_path, staged_artifact, actual_sha256)
        )
        audit = audit_artifact(staged_artifact, actual_sha256, pipeline_report)
        completeness = audit["completeness"]
        review = pipeline_report.get("review") or {
            "needsReview": False,
            "summary": {
                "potentialTowerCount": 0,
                "unresolvedMonsterCount": 0,
                "unresolvedAbilityCount": 0,
            },
        }
        status = (
            "ready"
            if all(completeness.values()) and not review.get("needsReview")
            else "needs_review"
        )
        timestamp = (
            now()
            if now is not None
            else datetime.now(timezone.utc).isoformat(timespec="seconds")
        )
        detected_version = str(
            pipeline_report.get("pipeline", {})
            .get("import", {})
            .get("map_info", {})
            .get("detected_version", "")
        ).strip()
        resolved_map_version = ""
        registered_match = re.fullmatch(
            r"V?(\d+(?:\.\d+){1,4})", str(map_version or "").strip(), re.I
        )
        if registered_match:
            resolved_map_version = f"V{registered_match.group(1)}"
        version_match = re.fullmatch(r"V?(\d+(?:\.\d+){1,4})", detected_version, re.I)
        if not resolved_map_version and version_match:
            resolved_map_version = f"V{version_match.group(1)}"
        version_identity_status = "source_verified" if version_match else "source_version_unknown"
        if registered_match and version_match and registered_match.group(1) != version_match.group(1):
            version_identity_status = "registered_source_conflict"
            status = "needs_review"

        manifest_counts = {
            "heroTowers": audit["heroTowerCount"],
            "growthTowers": audit["growthTowerCount"],
            "classifiedTowers": audit["classifiedTowerCount"],
            "skills": audit["skillCount"],
            "monsters": audit["monsterCount"],
            "waves": audit["waveCount"],
            "announcementEntries": audit["announcementEntryCount"],
        }
        common_fact_report = (
            (pipeline_report.get("pipeline") or {}).get("commonFactLayer")
            if isinstance(pipeline_report.get("pipeline"), dict)
            else None
        )
        if isinstance(common_fact_report, dict):
            manifest_counts.update(
                {
                    "commonFactEntities": int(common_fact_report.get("entities", 0)),
                    "commonFactRelations": int(common_fact_report.get("relations", 0)),
                    "commonFacts": int(common_fact_report.get("facts", 0)),
                }
            )

        manifest = {
            "versionIdentityStatus": version_identity_status,
            "registeredMapVersion": str(map_version or ""),
            "detectedMapVersion": f"V{version_match.group(1)}" if version_match else "",
            "snapshotIdentity": identity,
            "schemaVersion": 1,
            "profileSchemaVersion": profile_schema_version,
            "parserVersion": parser_version,
            "mapId": map_id,
            "mapSha256": actual_sha256,
            "sourceFile": map_path.name,
            "parsedAt": timestamp,
            "status": status,
            "counts": manifest_counts,
            "completeness": completeness,
            "review": review.get("summary", {}),
        }
        if isinstance(common_fact_report, dict):
            manifest["commonFactBuilderVersion"] = str(
                common_fact_report.get("builderVersion")
                or COMMON_FACT_BUILDER_VERSION
            )
        if resolved_map_version:
            manifest["mapVersion"] = resolved_map_version
        write_json(staged_artifact / "manifest.json", manifest)
        write_json(staged_artifact / "version_info.json", manifest)
        _publish_artifact(staged_artifact, final_artifact)
        return {"cache_hit": False, "manifest": manifest}
    finally:
        if staging_root.exists():
            shutil.rmtree(staging_root)



def parse_registered_map(map_path, output_directory, expected_sha256, map_id, **kwargs):
    from coverage_ledger import coverage_available
    recover_interrupted(output_directory)
    identity = snapshot_identity(expected_sha256)
    identity["parserVersion"] = kwargs.get("parser_version", PARSER_VERSION)
    identity["parserConfigVersion"] = str(kwargs.get("profile_schema_version", PROFILE_SCHEMA_VERSION))
    needs_coverage = kwargs.get("force", False) or not coverage_available(output_directory, expected_sha256)
    ledger = CoverageLedger(output_directory, map_path, expected_sha256, identity,
                            mode="parse" if needs_coverage else "cache")
    try:
        with active(ledger):
            if needs_coverage:
                ledger.call("source_inventory", build_source_inventory, ledger, stage="discover")
                ledger.call("persistent_text", persist_text, ledger, stage="decode")
            result = ledger.call("registered_pipeline", _parse_registered_map_business,
                                 map_path, output_directory, expected_sha256, map_id, stage="build", **kwargs)
            if result["cache_hit"]:
                ledger.event("build", "business_cache", "outcome_unobserved", reason="legacy_missing" if needs_coverage else "cache_reused_no_parser_attempt")
            ledger.finish("completed", published=not result["cache_hit"])
            from build_coverage_facts import build_coverage_facts
            build_coverage_facts(output_directory)
            from build_mechanic_facts import build_mechanic_facts
            build_mechanic_facts(output_directory)
            return result
    except BaseException as exc:
        if ledger.manifest["status"] == "running":
            ledger.event("build", "a1_pipeline", "read_failed" if isinstance(exc, OSError) else "parse_failed", error=exc)
            ledger.finish("failed")
            from build_coverage_facts import build_coverage_facts
            build_coverage_facts(output_directory)
        raise


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="解析已登记地图并发布独立塔数据工件")
    parser.add_argument("--map-path", required=True)
    parser.add_argument("--output-directory", required=True)
    parser.add_argument("--expected-sha256", required=True)
    parser.add_argument("--map-id", required=True)
    parser.add_argument("--map-version", default="")
    parser.add_argument("--parser-version", default=PARSER_VERSION)
    parser.add_argument(
        "--profile-schema-version", type=int, default=PROFILE_SCHEMA_VERSION
    )
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--coverage-only", action="store_true")
    parser.add_argument("--runtime-recipe")
    parser.add_argument("--runtime-recipe-sha256")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.coverage_only:
        rebuilt = ensure_coverage(Path(args.output_directory), Path(args.map_path), args.expected_sha256, snapshot_identity(args.expected_sha256))
        print(json.dumps({"coverage_only": True, "rebuilt": rebuilt}))
        return 0
    result = parse_registered_map(
        Path(args.map_path),
        Path(args.output_directory),
        args.expected_sha256,
        args.map_id,
        parser_version=args.parser_version,
        profile_schema_version=args.profile_schema_version,
        map_version=args.map_version,
        force=args.force,
    )
    if args.runtime_recipe:
        archive=Path(args.runtime_recipe).read_bytes()
        if not args.runtime_recipe_sha256 or hashlib.sha256(archive).hexdigest()!=args.runtime_recipe_sha256:raise ValueError('runtime_recipe_archive_integrity')
        raw=gzip.decompress(archive)
        if len(raw)>256*1024*1024:raise ValueError('runtime_recipe_decoded_bounds')
        recipe=json.loads(raw)
        materialized=materialize_runtime_recipe(recipe,Path(args.output_directory)/'artifacts'/'raw',args.expected_sha256)
        target=Path(args.output_directory)/'artifacts'/'runtime_contract_input.json'
        write_json(target,materialized)
        result['runtimeContractMaterialization']=materialized['materialization']
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
