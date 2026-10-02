"""Stage all registered history with the current parser; formal publication is separate."""

from __future__ import annotations

import argparse
import json
import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import parse_registered_map as parser
from backfill_common_fact_layers import validate_common_layer
from packaging_history import HistoryStore
from storage_lifecycle import LifecycleError, StorageLifecycle


ROOT = Path(__file__).resolve().parents[1]
DATABASE = ROOT / "app_data/database/green-circle.db"


def guarded_stage(path: Path) -> Path:
    resolved = path.resolve()
    managed = (ROOT / ".packaging" / "work" / "managed").resolve()
    if not resolved.is_relative_to(managed) or len(resolved.relative_to(managed).parts) != 2:
        raise ValueError("Stage must be .packaging/work/managed/<workspace-id>/data")
    workspace_id, payload_name = resolved.relative_to(managed).parts
    if payload_name != "data":
        raise ValueError("Stage must be the data directory of a managed TEMP workspace")
    marker_path = resolved.parent / ".lifecycle.json"
    try:
        marker = json.loads(marker_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError("Stage workspace is missing a valid lifecycle marker") from exc
    if marker.get("workspaceId") != workspace_id or marker.get("kind") != "TEMP" or marker.get("state") != "running":
        raise ValueError("Stage workspace lifecycle marker is not a running TEMP workspace")
    return resolved


def inventory(latest_count: int | None = None):
    baseline = json.loads((ROOT / "config/common-fact-release-baseline.json").read_text(encoding="utf-8"))
    expected = {(row["version"], row["fileHash"]) for row in baseline["expectedMaps"]}
    with sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True) as connection:
        connection.row_factory = sqlite3.Row
        maps = [dict(row) for row in connection.execute("SELECT * FROM maps WHERE COALESCE(data_role, 'user') != 'bundled_history'")]
    if {(row["version"], row["file_hash"]) for row in maps} != expected or len(maps) != len(expected):
        raise ValueError("Registered history identities differ from reviewed baseline")
    for row in maps:
        folder = Path(row["data_directory"]).resolve()
        if folder != (ROOT / "app_data/maps" / row["id"]).resolve():
            raise ValueError("Map data directory is outside the expected map workspace")
        sources = list((folder / "source").glob("*.w3x"))
        if len(sources) != 1 or parser.file_sha256(sources[0]) != row["file_hash"]:
            raise ValueError(f"Original source hash mismatch: {row['version']}")
        row["source"] = sources[0]
    if latest_count is not None:
        if latest_count < 1:
            raise ValueError("latest_count must be positive")
        return sorted(maps, key=lambda row: (row.get("file_modified_at") or row["created_at"], row["id"]), reverse=True)[:latest_count]
    return sorted(maps, key=lambda row: tuple(map(int, row["version"].lstrip("Vv").split("."))))


def stage_history(stage: Path, execute=False, resume=False, latest_count=None):
    stage = guarded_stage(stage)
    maps = inventory(latest_count)
    print(json.dumps({"execute": execute, "stage": str(stage), "versions": [row["version"] for row in maps]}, ensure_ascii=False), flush=True)
    if not execute:
        return
    stage.mkdir(parents=True, exist_ok=True)
    code_hashes = {path.name: parser.file_sha256(path) for path in (ROOT / "tools").glob("*.py")}
    report = {"schemaVersion": 1, "latestCount": latest_count, "startedAt": datetime.now(timezone.utc).isoformat(), "parserVersion": parser.PARSER_VERSION, "codeHashes": code_hashes, "maps": []}
    report_path = stage / "reparse-report.json"
    if report_path.exists():
        if not resume:
            raise ValueError("Existing stage report requires --resume or a fresh stage directory")
        report = json.loads(report_path.read_text(encoding="utf-8"))
        if report.get("latestCount") != latest_count:
            raise ValueError("Cannot resume a different date selection")
        if report.get("codeHashes") != code_hashes or report.get("parserVersion") != parser.PARSER_VERSION:
            raise ValueError("Cannot resume with different source code")
        completed = report.get("maps", [])
        if [(item["mapId"], item["version"]) for item in completed] != [(row["id"], row["version"]) for row in maps[:len(completed)]]:
            raise ValueError("Completed map identities do not match the current inventory")
        for item, row in zip(completed, maps):
            root = stage / row["id"] / "artifacts"
            if parser.read_json(root / "manifest.json") != item["manifest"]:
                raise ValueError("Completed manifest changed before resume")
            if validate_common_layer(root, row["file_hash"]) != item["validatedGraph"]:
                raise ValueError("Completed graph changed before resume")
    else:
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for row in maps[len(report["maps"]):]:
        result = parser.parse_registered_map(
            row["source"],
            stage / row["id"],
            row["file_hash"],
            row["id"],
            map_version=row["version"],
            force=True,
        )
        layer = validate_common_layer(stage / row["id"] / "artifacts", row["file_hash"])
        report["maps"].append({"version": row["version"], "mapId": row["id"], "manifest": result["manifest"], "validatedGraph": layer})
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Reparsed {row['version']} ({len(report['maps'])}/{len(maps)})", flush=True)
        if any(parser.file_sha256(ROOT / "tools" / name) != value for name, value in code_hashes.items()):
            raise ValueError("Parser source changed during staging; reparse with one consistent revision")
    with sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True) as source:
        with sqlite3.connect(stage / "staged.db") as destination:
            source.backup(destination)
            for row in maps:
                destination.execute("UPDATE maps SET data_directory=? WHERE id=?", (str(stage / row["id"]), row["id"]))
    report["finishedAt"] = datetime.now(timezone.utc).isoformat()
    report["formalDatabaseSha256"] = parser.file_sha256(DATABASE)
    (stage / "reparse-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def publish_history(stage: Path, latest_count=None, snapshot_id=None, keep_milestone=False):
    stage = guarded_stage(stage)
    if not snapshot_id or not keep_milestone:
        raise ValueError("Publication requires explicit --snapshot-id and --keep-milestone for durable history")
    history = HistoryStore(ROOT)
    backup_snapshot_id = f"{snapshot_id}-formal-backup"
    for candidate in (snapshot_id, backup_snapshot_id):
        if (history.snapshots_root / candidate).exists():
            raise ValueError(f"Snapshot already exists; refusing to publish: {candidate}")
    report = json.loads((stage / "reparse-report.json").read_text(encoding="utf-8"))
    if report.get("latestCount") != latest_count:
        raise ValueError("Publication scope differs from the staged date selection")
    maps = inventory(latest_count)
    if [(item["mapId"], item["version"]) for item in report.get("maps", [])] != [(row["id"], row["version"]) for row in maps]:
        raise ValueError("Selected map identities changed since staging")
    if not report.get("finishedAt") or report.get("parserVersion") != parser.PARSER_VERSION or len(report.get("maps", [])) != len(maps):
        raise ValueError("Staged history is incomplete or from another parser")
    if any(parser.file_sha256(ROOT / "tools" / name) != value for name, value in report["codeHashes"].items()):
        raise ValueError("Parser source changed after staging")
    if parser.file_sha256(DATABASE) != report["formalDatabaseSha256"]:
        raise ValueError("Formal database changed since staging")
    for row in maps:
        artifact = stage / row["id"] / "artifacts"
        manifest = parser.read_json(artifact / "manifest.json")
        if manifest["mapId"] != row["id"] or manifest["mapSha256"] != row["file_hash"] or manifest["parserVersion"] != parser.PARSER_VERSION:
            raise ValueError("Staged map identity mismatch")
        validate_common_layer(artifact, row["file_hash"])
    backup = stage / "formal-backup"
    if backup.exists():
        raise ValueError("A formal backup already exists; inspect before another publication")
    backup.mkdir()
    # All backups finish before the first formal artifact is touched.
    for row in maps:
        shutil.copytree(Path(row["data_directory"]) / "artifacts", backup / row["id"] / "artifacts")
    history.create(
        backup,
        backup_snapshot_id,
        "Formal map artifacts immediately before staged history publication",
        {
            "mapIds": [row["id"] for row in maps],
            "mapVersions": [row["version"] for row in maps],
            "mapSha256": {row["id"]: row["file_hash"] for row in maps},
            "parserVersion": parser.PARSER_VERSION,
            "phase": "before",
        },
        keep_milestone=True,
    )
    history.promote(backup_snapshot_id, backup_snapshot_id,
                    "Formal map artifacts immediately before staged history publication")
    touched = []
    try:
        for row in maps:
            touched.append(row)
            parser._publish_artifact(stage / row["id"] / "artifacts", Path(row["data_directory"]) / "artifacts")
            print(f"Published {row['version']}", flush=True)
    except BaseException:
        for row in reversed(touched):
            parser._publish_artifact(backup / row["id"] / "artifacts", Path(row["data_directory"]) / "artifacts")
        raise
    if parser.file_sha256(DATABASE) != report["formalDatabaseSha256"]:
        raise ValueError("Formal database changed during publication; inspect before release")
    (stage / "publication.json").write_text(json.dumps({"publishedAt": datetime.now(timezone.utc).isoformat(), "mapCount": len(maps), "databaseUnchanged": True}, indent=2) + "\n", encoding="utf-8")
    history.create(
        stage,
        snapshot_id,
        "Verified registered-map reparse output and publication record",
        {
            "mapIds": [row["id"] for row in maps],
            "mapVersions": [row["version"] for row in maps],
            "parserVersion": parser.PARSER_VERSION,
            "formalDatabaseSha256": report["formalDatabaseSha256"],
            "phase": "after",
            "formalBackupSnapshotId": backup_snapshot_id,
        },
        keep_milestone=True,
    )
    history.promote(snapshot_id, snapshot_id,
                    "Verified registered-map reparse output and publication record")
    workspace_id = stage.parent.name
    try:
        StorageLifecycle(ROOT).finish(workspace_id, succeeded=True)
    except LifecycleError as exc:
        raise ValueError(f"Published, but managed staging workspace could not be retired: {exc}") from exc


if __name__ == "__main__":
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--stage", type=Path, required=True)
    arguments.add_argument("--execute", action="store_true")
    arguments.add_argument("--publish", action="store_true")
    arguments.add_argument("--resume", action="store_true")
    arguments.add_argument("--latest-count", type=int, help="Only the newest N maps by file date, including archived maps")
    arguments.add_argument("--snapshot-id", help="required with --publish; names the durable CAS snapshot")
    arguments.add_argument("--keep-milestone", action="store_true",
                           help="required with --publish; explicitly retain the before/after history")
    args = arguments.parse_args()
    if args.publish:
        if not args.execute:
            arguments.error("Publication requires --execute")
        publish_history(args.stage, args.latest_count, args.snapshot_id, args.keep_milestone)
    else:
        stage_history(args.stage, args.execute, args.resume, args.latest_count)
