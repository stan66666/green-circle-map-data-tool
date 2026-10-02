#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Preview or backfill common-fact layers for every published map artifact."""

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
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MAPS_ROOT = ROOT / "app_data" / "maps"
MAP_ID_PATTERN = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def _load_builder():
    module_path = ROOT / "tools" / "build_common_fact_layer.py"
    spec = importlib.util.spec_from_file_location("build_common_fact_layer", module_path)
    if spec is None or spec.loader is None:
        raise RuntimeError("无法加载公共事实层构建器")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


BUILDER = _load_builder()


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON 根节点必须是对象：{path}")
    return value


def write_json_atomic(path: Path, value: dict[str, Any]) -> None:
    write_bytes_atomic(
        path,
        (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
    )


def write_bytes_atomic(path: Path, value: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary.write_bytes(value)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while block := source.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def validate_common_layer(artifact_root: Path, expected_sha256: str) -> dict[str, Any]:
    common_root = artifact_root / "common_facts"
    manifest = read_json(common_root / "manifest.json")
    if manifest.get("graphFile") != "common_fact_layer.json.gz":
        raise ValueError("公共事实图文件名无效")
    graph_path = common_root / "common_fact_layer.json.gz"
    if manifest.get("builderVersion") != BUILDER.BUILDER_VERSION:
        raise ValueError("公共事实构建器版本不一致")
    if manifest.get("mapSha256") != expected_sha256:
        raise ValueError("公共事实地图身份不一致")
    if manifest.get("semanticCoverageStatus") != BUILDER.SEMANTIC_COVERAGE_STATUS:
        raise ValueError("公共事实层尚未达到逐字段对比状态")
    if manifest.get("sourceCoverageComplete") is not True:
        raise ValueError("公共事实层源工件覆盖不完整")
    if not graph_path.is_file():
        raise ValueError("公共事实压缩图缺失")
    if manifest.get("archiveSha256") != file_sha256(graph_path):
        raise ValueError("公共事实压缩图哈希不一致")
    document = BUILDER.read_gzip_json(graph_path)
    BUILDER.validate_document(document, expected_sha256)
    graph_sha256 = hashlib.sha256(
        BUILDER.canonical_json(document).encode("utf-8")
    ).hexdigest()
    if manifest.get("graphSha256") != graph_sha256:
        raise ValueError("公共事实解压内容哈希不一致")
    counts = manifest.get("counts") or {}
    if any(counts.get(key) != len(document[key]) for key in (
        "sourceArtifacts", "entities", "relations", "facts",
    )):
        raise ValueError("公共事实清单与事实图计数不一致")
    return {
        "builderVersion": str(manifest["builderVersion"]),
        "entities": int((manifest.get("counts") or {}).get("entities", 0)),
        "relations": int((manifest.get("counts") or {}).get("relations", 0)),
        "facts": int((manifest.get("counts") or {}).get("facts", 0)),
        "graphSha256": graph_sha256,
    }


def metadata_is_current(manifest: dict[str, Any], layer: dict[str, Any]) -> bool:
    completeness = manifest.get("completeness")
    counts = manifest.get("counts")
    return (
        isinstance(completeness, dict)
        and completeness.get("factCoverage") is True
        and manifest.get("commonFactBuilderVersion") == layer["builderVersion"]
        and isinstance(counts, dict)
        and counts.get("commonFactEntities") == layer["entities"]
        and counts.get("commonFactRelations") == layer["relations"]
        and counts.get("commonFacts") == layer["facts"]
    )


def apply_metadata(
    artifact_root: Path,
    manifest: dict[str, Any],
    layer: dict[str, Any],
    build_report: dict[str, Any] | None,
) -> None:
    updated = json.loads(json.dumps(manifest, ensure_ascii=False))
    updated.setdefault("counts", {}).update(
        {
            "commonFactEntities": layer["entities"],
            "commonFactRelations": layer["relations"],
            "commonFacts": layer["facts"],
        }
    )
    updated.setdefault("completeness", {})["factCoverage"] = True
    updated["commonFactBuilderVersion"] = layer["builderVersion"]
    updates = {artifact_root / "manifest.json": updated}

    integrity_path = artifact_root / "audit" / "integrity.json"
    if integrity_path.is_file():
        integrity = read_json(integrity_path)
        integrity.setdefault("completeness", {})["factCoverage"] = True
        updates[integrity_path] = integrity

    pipeline_path = artifact_root / "audit" / "pipeline_report.json"
    if pipeline_path.is_file():
        pipeline = read_json(pipeline_path)
        pipeline.setdefault("completeness", {})["factCoverage"] = True
        if build_report is not None:
            pipeline.setdefault("pipeline", {})["commonFactLayer"] = build_report
        updates[pipeline_path] = pipeline

    originals = {path: path.read_bytes() for path in updates}
    written: list[Path] = []
    try:
        for path, value in updates.items():
            write_json_atomic(path, value)
            written.append(path)
    except Exception:
        for path in reversed(written):
            write_bytes_atomic(path, originals[path])
        raise


def published_artifacts(maps_root: Path, map_ids: set[str]) -> list[tuple[str, Path, dict[str, Any]]]:
    records: list[tuple[str, Path, dict[str, Any]]] = []
    for map_directory in sorted(maps_root.iterdir(), key=lambda item: item.name):
        if (
            not map_directory.is_dir()
            or not MAP_ID_PATTERN.fullmatch(map_directory.name)
            or (map_ids and map_directory.name not in map_ids)
        ):
            continue
        artifact_root = map_directory / "artifacts"
        manifest_path = artifact_root / "manifest.json"
        try:
            manifest = read_json(manifest_path)
        except FileNotFoundError as error:
            raise ValueError(f"地图 {map_directory.name} 缺少解析清单") from error
        if manifest.get("status") not in {"ready", "needs_review"}:
            continue
        records.append((map_directory.name, artifact_root, manifest))
    return records


def inspect_map(map_id: str, artifact_root: Path, manifest: dict[str, Any]) -> dict[str, Any]:
    expected_sha256 = str(manifest.get("mapSha256") or "")
    if len(expected_sha256) != 64:
        return {"mapId": map_id, "version": manifest.get("version", ""), "action": "error", "error": "地图 SHA-256 无效"}
    try:
        layer = validate_common_layer(artifact_root, expected_sha256)
    except (FileNotFoundError, OSError, ValueError, json.JSONDecodeError) as error:
        return {
            "mapId": map_id,
            "version": manifest.get("version", ""),
            "action": "rebuild",
            "reason": str(error),
        }
    return {
        "mapId": map_id,
        "version": manifest.get("version", ""),
        "action": "none" if metadata_is_current(manifest, layer) else "metadata",
        **layer,
    }


def rebuild_map(
    map_id: str,
    artifact_root: Path,
    manifest: dict[str, Any],
    workspace_path: Path | None = None,
) -> dict[str, Any]:
    if workspace_path is None:
        raise ValueError("重建公共事实层必须显式提供受管理 workspace 路径")
    workspace_path.mkdir(parents=True, exist_ok=True)
    expected_sha256 = str(manifest["mapSha256"])
    common_root = artifact_root / "common_facts"
    backup_root = artifact_root / f".common-facts-backup-{uuid.uuid4().hex}"
    publication_root = artifact_root / f".common-facts-publish-{uuid.uuid4().hex}"
    build_report: dict[str, Any] | None = None
    replaced = False
    with tempfile.TemporaryDirectory(prefix=f"common-facts-build-{map_id}-", dir=workspace_path) as temp_dir:
        staging_root = Path(temp_dir) / "common_facts"
        build_report = BUILDER.build_common_fact_layer(
            artifact_root,
            expected_sha256,
            staging_root,
        )
        layer = validate_common_layer(staging_root.parent, expected_sha256)
        try:
            # Do not promote the private Windows ACL of TemporaryDirectory.
            shutil.copytree(staging_root, publication_root)
            if common_root.exists():
                os.replace(common_root, backup_root)
            os.replace(publication_root, common_root)
            replaced = True
            apply_metadata(artifact_root, manifest, layer, build_report)
        except Exception:
            if replaced and common_root.exists():
                shutil.rmtree(common_root)
            if backup_root.exists():
                os.replace(backup_root, common_root)
            raise
        else:
            if backup_root.exists():
                shutil.rmtree(backup_root)
        finally:
            if publication_root.exists():
                shutil.rmtree(publication_root)
    return {"mapId": map_id, "action": "rebuilt", **layer}


def run(
    maps_root: Path,
    map_ids: set[str],
    execute: bool,
    workspace_path: Path | None = None,
) -> dict[str, Any]:
    records = published_artifacts(maps_root, map_ids)
    results: list[dict[str, Any]] = []
    for map_id, artifact_root, manifest in records:
        inspected = inspect_map(map_id, artifact_root, manifest)
        if not execute or inspected["action"] in {"none", "error"}:
            results.append(inspected)
            continue
        if inspected["action"] == "metadata":
            layer = validate_common_layer(artifact_root, str(manifest["mapSha256"]))
            apply_metadata(artifact_root, manifest, layer, None)
            results.append({"mapId": map_id, "action": "metadata_updated", **layer})
            continue
        results.append(rebuild_map(map_id, artifact_root, manifest, workspace_path))

    summary = {
        "mapCount": len(records),
        "rebuilt": sum(item["action"] == "rebuilt" for item in results),
        "metadataUpdated": sum(item["action"] == "metadata_updated" for item in results),
        "pendingRebuild": sum(item["action"] == "rebuild" for item in results),
        "pendingMetadata": sum(item["action"] == "metadata" for item in results),
        "errors": sum(item["action"] == "error" for item in results),
    }
    return {
        "schemaVersion": 1,
        "mode": "execute" if execute else "preview",
        "mapsRoot": str(maps_root.resolve()),
        "summary": summary,
        "maps": results,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--maps-root", type=Path, default=DEFAULT_MAPS_ROOT)
    parser.add_argument("--map-id", action="append", default=[])
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args(argv)
    if args.execute:
        sys.path.insert(0, str(ROOT / "tools"))
        from storage_lifecycle import TaskWorkspace

        with TaskWorkspace(ROOT, "backfill published common-fact layers") as workspace:
            report = run(args.maps_root, set(args.map_id), True, workspace.path)
            summary = report["summary"]
            succeeded = not summary["errors"] and not summary["pendingRebuild"] and not summary["pendingMetadata"]
            workspace.finish(succeeded=succeeded)
    else:
        report = run(args.maps_root, set(args.map_id), False)
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    summary = report["summary"]
    return 1 if summary["errors"] or (args.execute and (summary["pendingRebuild"] or summary["pendingMetadata"])) else 0


if __name__ == "__main__":
    raise SystemExit(main())
