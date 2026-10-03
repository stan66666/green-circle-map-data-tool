from __future__ import annotations

import argparse
import json
import sqlite3
import shutil
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from typing import Any


ZERO_ROW_TABLES = (
    "battle_records",
    "battle_record_growth_towers",
    "battle_record_hero_towers",
    "data_snapshots",
    "comparison_results",
    "migration_batches",
    "app_settings",
)
ROOT = Path(__file__).resolve().parents[1]


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON 根节点必须是对象：{path}")
    return value


def count_rows(connection: sqlite3.Connection, table: str) -> int:
    return int(connection.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])


def validate_directory(root: Path) -> dict[str, Any]:
    root = root.resolve()
    failures: list[str] = []
    resources = root / "resources"
    seed = resources / "seed-app-data"
    database_path = seed / "database" / "green-circle.db"
    manifest_path = seed / "bundled-maps.json"
    required = (
        root / "无聊的小工具.exe",
        root / "版本信息.json",
        root / "使用说明.txt",
        resources / "parser" / "green-circle-parser.exe",
        resources / "app" / "dist" / "electron" / "main.js",
        database_path,
        manifest_path,
    )
    for path in required:
        if not path.is_file():
            failures.append(f"缺少分享包文件：{path.relative_to(root)}")

    if failures:
        return {"passed": False, "root": str(root), "failures": failures}

    manifest = read_json(manifest_path)
    baseline_id = str(manifest.get("baselineMapId") or "")
    baseline_hash = str(manifest.get("baselineHash") or "")
    if manifest.get("schemaVersion") != 1 or not baseline_id:
        failures.append("内置数据基座清单无效")
    if len(baseline_hash) != 64:
        failures.append("内置数据基座 SHA-256 无效")

    maps_root = seed / "maps"
    map_directories = sorted(path.name for path in maps_root.iterdir() if path.is_dir())
    if map_directories != [baseline_id]:
        failures.append(f"分享包必须且只能包含一个地图数据基座：{map_directories}")
    forbidden_maps = sorted(str(path.relative_to(root)) for path in seed.rglob("*.w3x"))
    forbidden_sources = sorted(
        str(path.relative_to(root)) for path in seed.rglob("source") if path.is_dir()
    )
    if forbidden_maps:
        failures.append(f"分享包含原始地图文件：{forbidden_maps}")
    if forbidden_sources:
        failures.append(f"分享包含原始地图目录：{forbidden_sources}")

    artifact_manifest_path = maps_root / baseline_id / "artifacts" / "manifest.json"
    if not artifact_manifest_path.is_file():
        failures.append("数据基座缺少解析清单")
        artifact_manifest: dict[str, Any] = {}
    else:
        artifact_manifest = read_json(artifact_manifest_path)
        if artifact_manifest.get("mapId") != baseline_id:
            failures.append("数据基座解析清单 mapId 不一致")
        if str(artifact_manifest.get("mapSha256") or "") != baseline_hash:
            failures.append("数据基座解析清单哈希不一致")
        if artifact_manifest.get("status") != "ready":
            failures.append(f"数据基座不是 ready：{artifact_manifest.get('status')}")

    database_uri_path = str(database_path)
    if database_uri_path.startswith("\\\\?\\UNC\\"):
        database_uri_path = "\\\\" + database_uri_path[8:]
    elif database_uri_path.startswith("\\\\?\\"):
        database_uri_path = database_uri_path[4:]
    connection = sqlite3.connect(Path(database_uri_path).as_uri() + "?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        integrity = str(connection.execute("PRAGMA integrity_check").fetchone()[0])
        foreign_key_issues = len(connection.execute("PRAGMA foreign_key_check").fetchall())
        if integrity != "ok":
            failures.append(f"分享包数据库完整性失败：{integrity}")
        if foreign_key_issues:
            failures.append(f"分享包数据库存在 {foreign_key_issues} 条外键异常")
        migration_version = int(
            connection.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0]
        )
        if migration_version != 8:
            failures.append(f"分享包数据库 migration 应为 8，实际为 {migration_version}")

        map_rows = connection.execute(
            """
            SELECT id, name, file_path, repository_file_path, data_directory,
                   data_role, deleted_at
            FROM maps
            """
        ).fetchall()
        if len(map_rows) != 1:
            failures.append(f"分享包数据库地图应为 1 条，实际为 {len(map_rows)}")
        elif dict(map_rows[0]) != {
            "id": baseline_id,
            "name": "内置数据基座",
            "file_path": "内置数据基座",
            "repository_file_path": None,
            "data_directory": f"maps/{baseline_id}",
            "data_role": "baseline",
            "deleted_at": None,
        }:
            failures.append(f"分享包数据基座身份或隐私字段错误：{dict(map_rows[0])}")

        counts = {
            "maps": count_rows(connection, "maps"),
            "growth_towers": count_rows(connection, "growth_towers"),
            "hero_towers": count_rows(connection, "hero_towers"),
        }
        declared_counts = artifact_manifest.get("counts") or {}
        declared_growth = declared_counts.get("growthTowers")
        declared_hero = declared_counts.get("heroTowers")
        if not isinstance(declared_growth, int) or counts["growth_towers"] != declared_growth:
            failures.append("数据库成长塔数量与基座解析清单不一致")
        if not isinstance(declared_hero, int) or counts["hero_towers"] != declared_hero:
            failures.append("数据库英雄塔数量与基座解析清单不一致")
        for table in ZERO_ROW_TABLES:
            row_count = count_rows(connection, table)
            counts[table] = row_count
            if row_count != 0:
                failures.append(f"分享包不应包含 {table} 数据，实际 {row_count} 条")
    finally:
        connection.close()

    private_path_hits: list[str] = []
    for path in seed.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in {".json", ".txt", ".md", ".csv"}:
            continue
        text = path.read_text(encoding="utf-8-sig", errors="ignore")
        normalized_text = text.replace("\\\\", "\\")
        if "C:\\Users\\" in normalized_text or "C:/Users/" in normalized_text:
            private_path_hits.append(str(path.relative_to(root)))
    if private_path_hits:
        failures.append(f"分享包数据基座泄露本机用户路径：{private_path_hits}")

    return {
        "passed": not failures,
        "root": str(root),
        "baselineMapId": baseline_id,
        "baselineHash": baseline_hash,
        "mapDirectoryCount": len(map_directories),
        "databaseCounts": counts,
        "integrityCheck": integrity,
        "foreignKeyIssueCount": foreign_key_issues,
        "migrationVersion": migration_version,
        "failures": failures,
    }


def safe_archive_members(archive: zipfile.ZipFile) -> tuple[str | None, list[str]]:
    failures: list[str] = []
    top_levels: set[str] = set()
    for info in archive.infolist():
        path = PurePosixPath(info.filename.replace("\\", "/"))
        if path.is_absolute() or ".." in path.parts:
            failures.append(f"压缩包存在不安全路径：{info.filename}")
            continue
        if path.parts:
            top_levels.add(path.parts[0])
    if len(top_levels) != 1:
        failures.append(f"压缩包顶层目录数量不是 1：{sorted(top_levels)}")
        return None, failures
    return next(iter(top_levels)), failures


def validate_archive(path: Path, workspace_path: Path | None = None) -> dict[str, Any]:
    path = path.resolve()
    with zipfile.ZipFile(path) as archive:
        archive_entry_count = len(archive.infolist())
        first_bad_file = archive.testzip()
        top_level, failures = safe_archive_members(archive)
        if first_bad_file:
            failures.append(f"压缩包 CRC 校验失败：{first_bad_file}")
        if failures or not top_level:
            return {"passed": False, "archive": str(path), "failures": failures}
        if workspace_path is None:
            with tempfile.TemporaryDirectory(prefix="green-circle-release-gate-") as temp_dir:
                archive.extractall(temp_dir)
                result = validate_directory(Path(temp_dir) / top_level)
        else:
            extraction_root = workspace_path / "av"
            extraction_root.mkdir(parents=True, exist_ok=False)
            archive.extractall(extraction_root)
            result = validate_directory(extraction_root / top_level)
            if result["passed"]:
                shutil.rmtree(extraction_root)
    result["archive"] = str(path)
    result["archiveEntryCount"] = archive_entry_count
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="验收朋友版目录或最终 ZIP")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--root", type=Path)
    source.add_argument("--archive", type=Path)
    parser.add_argument("--output", type=Path)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.root:
        result = validate_directory(args.root)
    else:
        sys.path.insert(0, str(ROOT / "tools"))
        from storage_lifecycle import TaskWorkspace

        workspace_id = "zip-" + uuid.uuid4().hex[:8]
        with TaskWorkspace(
            ROOT,
            "verify friends release archive",
            workspace_id=workspace_id,
        ) as workspace:
            result = validate_archive(args.archive, workspace.path)
            workspace.finish(succeeded=bool(result["passed"]))
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(
            json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
