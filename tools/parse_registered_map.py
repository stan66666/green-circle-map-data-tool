from __future__ import annotations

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


PARSER_VERSION = "28"
PROFILE_SCHEMA_VERSION = 4
TOWER_DATABASE_SCHEMA_VERSION = 2
REQUIRED_RAW_FILES = (
    "war3map.j",
    "Units__AbilityData.slk",
    "Units__UnitAbilities.slk",
    "Units__UpgradeData.slk",
    "Units__CampaignUnitStrings.txt",
)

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
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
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


def run_extraction_pipeline(
    map_path: Path, artifact_root: Path, expected_sha256: str
) -> dict[str, Any]:
    importer = _load_tool("import_map_version")
    output_layout = _load_tool("tower_output_layout")
    text_index = _load_tool("build_chinese_skill_text_index")
    raw_evidence = _load_tool("build_raw_evidence_layer")
    hero_panels = _load_tool("extract_hero_skill_panels")
    fact_layer = _load_tool("build_fact_layer")
    player_modules = _load_tool("build_player_tower_modules")
    monster_repository = _load_tool("build_monster_repository")
    announcement_extractor = _load_tool("extract_update_announcement")

    working_root = artifact_root.parent / "working"
    metadata = importer.import_map(map_path, working_root, expected_sha256)
    version_dir = working_root / "versions" / str(metadata["version"])
    if not version_dir.is_dir():
        raise RuntimeError("地图解包完成，但没有找到对应的版本目录")

    layout_report = output_layout.write_split_tower_data(version_dir)
    text_report = text_index.generate_text_index(version_dir)
    evidence_report = raw_evidence.generate_raw_evidence_layer(version_dir)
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
    )
    monster_report = monster_repository.build_monster_repository(
        version_dir,
        expected_sha256,
        artifact_root / "monsters",
    )
    _copy_runtime_artifacts(version_dir, artifact_root)
    announcement_report = announcement_extractor.extract_update_announcement(
        artifact_root / "raw",
        expected_sha256,
        artifact_root / "announcements" / "update_announcement.json",
    )

    raw_names = {path.name for path in (artifact_root / "raw").glob("*") if path.is_file()}
    completeness = runtime_completeness(player_report, monster_report, raw_names)
    report = {
        "hero_tower_count": int(player_report.get("hero_tower_count", 0)),
        "growth_tower_count": int(player_report.get("growth_tower_count", 0)),
        "classified_tower_count": int(player_report.get("classified_tower_count", 0)),
        "skill_count": int(player_report.get("skill_count", 0)),
        "monster_count": int(monster_report.get("uniqueMonsterCount", 0)),
        "wave_count": len(monster_report.get("waveNumbers", [])),
        "announcement_entry_count": int(announcement_report.get("entryCount", 0)),
        "completeness": completeness,
        "pipeline": {
            "import": metadata,
            "towerLayout": layout_report,
            "textIndex": text_report,
            "rawEvidence": evidence_report,
            "heroPanels": hero_report,
            "factLayer": fact_report,
            "playerProfiles": player_report,
            "monsterRepository": monster_report,
            "updateAnnouncement": announcement_report,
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
        "completeness": {
            "towerInventory": bool(completeness.get("towerInventory")),
            "skillText": bool(completeness.get("skillText")),
            "skillValues": bool(completeness.get("skillValues")),
            "monsterData": bool(completeness.get("monsterData")),
        },
    }
    write_json(artifact_root / "audit" / "integrity.json", audit)
    return audit


def _cache_matches(
    manifest: dict[str, Any] | None,
    map_id: str,
    expected_sha256: str,
    parser_version: str,
    profile_schema_version: int,
) -> bool:
    return bool(
        manifest
        and manifest.get("status") in {"ready", "needs_review"}
        and manifest.get("mapId") == map_id
        and manifest.get("mapSha256") == expected_sha256
        and manifest.get("parserVersion") == parser_version
        and manifest.get("profileSchemaVersion") == profile_schema_version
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
    shutil.copytree(target, backup)
    source_files = {path.relative_to(source) for path in source.rglob("*") if path.is_file()}
    target_files = {path.relative_to(target) for path in target.rglob("*") if path.is_file()}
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
            (path for path in target.rglob("*") if path.is_dir()),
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
            path.relative_to(target) for path in target.rglob("*") if path.is_file()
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
            os.replace(final_artifact, backup)
        except PermissionError:
            try:
                _replace_tree_in_place(staged_artifact, final_artifact, backup)
            finally:
                if backup.exists():
                    shutil.rmtree(backup)
            return
    try:
        try:
            os.replace(staged_artifact, final_artifact)
        except OSError:
            shutil.copytree(staged_artifact, final_artifact)
            shutil.rmtree(staged_artifact)
    except BaseException:
        if final_artifact.exists():
            shutil.rmtree(final_artifact)
        if had_previous and backup.exists() and not final_artifact.exists():
            os.replace(backup, final_artifact)
        raise
    if backup.exists():
        shutil.rmtree(backup)


def parse_registered_map(
    map_path: Path,
    output_directory: Path,
    expected_sha256: str,
    map_id: str,
    *,
    parser_version: str = PARSER_VERSION,
    profile_schema_version: int = PROFILE_SCHEMA_VERSION,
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
    current_manifest = read_json(final_artifact / "manifest.json")
    if not force and _cache_matches(
        current_manifest,
        map_id,
        actual_sha256,
        parser_version,
        profile_schema_version,
    ):
        return {"cache_hit": True, "manifest": current_manifest}

    staging_root = Path(
        tempfile.mkdtemp(prefix="gcp-", dir=tempfile.gettempdir())
    )
    staged_artifact = staging_root / "artifacts"
    staged_artifact.mkdir(parents=True)
    try:
        pipeline_report = pipeline(map_path, staged_artifact, actual_sha256)
        audit = audit_artifact(staged_artifact, actual_sha256, pipeline_report)
        completeness = audit["completeness"]
        status = "ready" if all(completeness.values()) else "needs_review"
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
        map_version = ""
        version_match = re.fullmatch(r"V?(\d+(?:\.\d+){1,4})", detected_version, re.I)
        if version_match:
            map_version = f"V{version_match.group(1)}"

        manifest = {
            "schemaVersion": 1,
            "profileSchemaVersion": profile_schema_version,
            "parserVersion": parser_version,
            "mapId": map_id,
            "mapSha256": actual_sha256,
            "sourceFile": map_path.name,
            "parsedAt": timestamp,
            "status": status,
            "counts": {
                "heroTowers": audit["heroTowerCount"],
                "growthTowers": audit["growthTowerCount"],
                "classifiedTowers": audit["classifiedTowerCount"],
                "skills": audit["skillCount"],
                "monsters": audit["monsterCount"],
                "waves": audit["waveCount"],
                "announcementEntries": audit["announcementEntryCount"],
            },
            "completeness": completeness,
        }
        if map_version:
            manifest["mapVersion"] = map_version
        write_json(staged_artifact / "manifest.json", manifest)
        write_json(staged_artifact / "version_info.json", manifest)
        _publish_artifact(staged_artifact, final_artifact)
        return {"cache_hit": False, "manifest": manifest}
    finally:
        if staging_root.exists():
            shutil.rmtree(staging_root)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="解析已登记地图并发布独立塔数据工件")
    parser.add_argument("--map-path", required=True)
    parser.add_argument("--output-directory", required=True)
    parser.add_argument("--expected-sha256", required=True)
    parser.add_argument("--map-id", required=True)
    parser.add_argument("--parser-version", default=PARSER_VERSION)
    parser.add_argument(
        "--profile-schema-version", type=int, default=PROFILE_SCHEMA_VERSION
    )
    parser.add_argument("--force", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    result = parse_registered_map(
        Path(args.map_path),
        Path(args.output_directory),
        args.expected_sha256,
        args.map_id,
        parser_version=args.parser_version,
        profile_schema_version=args.profile_schema_version,
        force=args.force,
    )
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
