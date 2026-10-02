#!/usr/bin/env python3
"""Content-addressed storage for recoverable .packaging history snapshots."""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import hashlib
import json
import os
import re
import shutil
import stat
import sys
import tempfile
import uuid
from pathlib import Path, PurePosixPath
from typing import Any, BinaryIO, Iterable


SCHEMA_VERSION = 1
CHUNK_SIZE = 1024 * 1024
TEXT_EXTENSIONS = {
    ".cfg", ".conf", ".csv", ".css", ".html", ".ini", ".j", ".js",
    ".json", ".log", ".md", ".py", ".slk", ".sql", ".ts", ".tsx",
    ".txt", ".xml", ".yaml", ".yml",
}
ALREADY_COMPRESSED = {
    ".7z", ".avif", ".br", ".bz2", ".gz", ".jpeg", ".jpg", ".mp3",
    ".mp4", ".png", ".webp", ".woff", ".woff2", ".xz", ".zip", ".zst",
}
SNAPSHOT_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
SHA_RE = re.compile(r"^[0-9a-f]{64}$")


class HistoryError(RuntimeError):
    """A fail-closed storage or safety error."""


def sha256_file(path: Path) -> tuple[str, int]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(CHUNK_SIZE):
            digest.update(chunk)
            size += len(chunk)
    return digest.hexdigest(), size


def _is_reparse(path: Path) -> bool:
    try:
        info = path.lstat()
    except OSError as exc:
        raise HistoryError(f"无法读取路径属性：{path}: {exc}") from exc
    reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0) & reparse_flag
    )


def _ensure_no_reparse_ancestors(path: Path, stop: Path) -> None:
    current = path
    stop = stop.resolve()
    while True:
        if _is_reparse(current):
            raise HistoryError(f"不接受符号链接或 reparse point：{current}")
        if current.resolve() == stop:
            break
        if current.parent == current:
            raise HistoryError(f"路径不在预期根目录内：{path}")
        current = current.parent


def _clear_readonly_for_deletion(root: Path) -> None:
    """Clear Windows read-only attributes only after a validated tree is approved for removal."""
    if os.name != "nt":
        return
    reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    readonly_flag = getattr(stat, "FILE_ATTRIBUTE_READONLY", 0x1)
    for current, dirnames, filenames in os.walk(root, topdown=True, followlinks=False):
        current_path = Path(current)
        for name in [*dirnames, *filenames]:
            path = current_path / name
            info = path.lstat()
            if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & reparse_flag:
                raise HistoryError(f"删除前发现符号链接或 reparse point：{path}")
            if getattr(info, "st_file_attributes", 0) & readonly_flag:
                try:
                    path.chmod(path.stat().st_mode | stat.S_IWRITE)
                except OSError as exc:
                    raise HistoryError(f"无法清除已验证退役内容的只读属性：{path}: {exc}") from exc


def _safe_manifest_path(value: str) -> PurePosixPath:
    if not isinstance(value, str) or not value or "\\" in value:
        raise HistoryError(f"manifest 路径格式无效：{value!r}")
    result = PurePosixPath(value)
    if result.is_absolute() or any(part in ("", ".", "..") for part in result.parts):
        raise HistoryError(f"manifest 路径越界：{value!r}")
    if result.parts and re.match(r"^[A-Za-z]:", result.parts[0]):
        raise HistoryError(f"manifest 路径包含盘符：{value!r}")
    windows_devices = {
        "CON", "PRN", "AUX", "NUL",
        *(f"COM{index}" for index in range(1, 10)),
        *(f"LPT{index}" for index in range(1, 10)),
    }
    for part in result.parts:
        stem = part.split(".", 1)[0].upper()
        if (
            any(char in part for char in '<>:"|?*')
            or part.endswith((" ", "."))
            or stem in windows_devices
        ):
            raise HistoryError(f"路径包含 Windows 不安全名称：{value!r}")
    return result


def _copy_stream(source: BinaryIO, target: BinaryIO) -> None:
    while chunk := source.read(CHUNK_SIZE):
        target.write(chunk)


class HistoryStore:
    def __init__(self, project_root: Path):
        self.project_root = project_root.resolve()
        self.packaging_root = self.project_root / ".packaging"
        self.objects_root = self.packaging_root / "objects" / "sha256"
        self.snapshots_root = self.packaging_root / "snapshots"
        self.milestones_root = self.packaging_root / "milestones"
        self.releases_root = self.packaging_root / "release-manifests"
        self.work_root = self.packaging_root / "work"
        self._verified_objects: dict[str, tuple[str, bool, int]] = {}

    def _ensure_layout(self) -> None:
        self.packaging_root.mkdir(parents=True, exist_ok=True)
        for path in (
            self.objects_root,
            self.snapshots_root,
            self.milestones_root,
            self.releases_root,
            self.work_root,
        ):
            path.mkdir(parents=True, exist_ok=True)

    def _snapshot_id(self, snapshot_id: str) -> str:
        if not SNAPSHOT_ID_RE.fullmatch(snapshot_id):
            raise HistoryError(f"snapshot id 格式无效：{snapshot_id!r}")
        return snapshot_id

    def _source_under_packaging(self, source: str | Path, allow_work: bool = False) -> Path:
        candidate = Path(source)
        if not candidate.is_absolute():
            candidate = self.project_root / candidate
        _ensure_no_reparse_ancestors(candidate, self.project_root)
        resolved = candidate.resolve(strict=True)
        try:
            resolved.relative_to(self.packaging_root.resolve())
        except ValueError as exc:
            raise HistoryError("历史快照来源必须位于项目 .packaging 内") from exc
        reserved = {"objects", "snapshots", "milestones", "release-manifests"}
        relative_to_packaging = resolved.relative_to(self.packaging_root.resolve())
        if (
            relative_to_packaging.parts
            and relative_to_packaging.parts[0] in reserved
        ) or (
            relative_to_packaging.parts == ("work",)
        ):
            raise HistoryError(f"不能把 .packaging/{relative_to_packaging.parts[0]} 当作来源")
        if not resolved.is_dir():
            raise HistoryError(f"来源不是目录：{resolved}")
        return resolved

    def _work_destination(self, destination: str | Path) -> Path:
        candidate = Path(destination)
        if not candidate.is_absolute():
            candidate = self.project_root / candidate
        resolved_parent = candidate.parent.resolve()
        try:
            resolved_parent.relative_to(self.work_root.resolve())
        except ValueError as exc:
            raise HistoryError("恢复目标必须位于 .packaging/work 内") from exc
        if candidate.exists() or candidate.is_symlink():
            raise HistoryError(f"恢复目标已存在，拒绝覆盖：{candidate}")
        candidate.parent.mkdir(parents=True, exist_ok=True)
        _ensure_no_reparse_ancestors(candidate.parent, self.project_root)
        if candidate.parent.resolve() != resolved_parent:
            raise HistoryError("恢复目标父路径在检查期间发生变化")
        return resolved_parent / candidate.name

    def _manifest_file(self, snapshot_id: str) -> Path:
        return self.snapshots_root / self._snapshot_id(snapshot_id) / "manifest.json"

    def _load_manifest(self, snapshot_id: str) -> dict[str, Any]:
        manifest_path = self._manifest_file(snapshot_id)
        _ensure_no_reparse_ancestors(manifest_path, self.packaging_root)
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise HistoryError(f"无法读取 snapshot manifest：{manifest_path}: {exc}") from exc
        if manifest.get("schemaVersion") != SCHEMA_VERSION:
            raise HistoryError(f"不支持的 manifest schema：{manifest.get('schemaVersion')!r}")
        if manifest.get("snapshotId") != snapshot_id:
            raise HistoryError("snapshot id 与 manifest 内容不一致")
        self._validate_manifest_entries(manifest)
        return manifest

    def _validate_manifest_entries(self, manifest: dict[str, Any]) -> None:
        files = manifest.get("files")
        directories = manifest.get("directories")
        if not isinstance(files, list) or not isinstance(directories, list):
            raise HistoryError("manifest 必须包含 files 和 directories 数组")
        seen: set[str] = set()
        folded: set[str] = set()
        file_paths: set[str] = set()
        directory_paths: set[str] = set()
        for entry in files:
            if not isinstance(entry, dict):
                raise HistoryError("manifest file entry 格式无效")
            relative = _safe_manifest_path(entry.get("path"))
            key = relative.as_posix()
            if key in seen or key.casefold() in folded:
                raise HistoryError(f"manifest 含重复或大小写冲突路径：{key}")
            seen.add(key)
            folded.add(key.casefold())
            file_paths.add(key.casefold())
            sha = entry.get("sha256")
            length = entry.get("size")
            blob_path = entry.get("blobPath")
            compressed = entry.get("compressed")
            if not isinstance(sha, str) or not SHA_RE.fullmatch(sha):
                raise HistoryError(f"manifest SHA-256 格式无效：{key}")
            if not isinstance(length, int) or length < 0:
                raise HistoryError(f"manifest 长度格式无效：{key}")
            if not isinstance(blob_path, str):
                raise HistoryError(f"manifest object 路径缺失：{key}")
            object_rel = _safe_manifest_path(blob_path)
            expected_prefix = PurePosixPath("objects/sha256") / sha[:2]
            if object_rel not in (expected_prefix / sha, expected_prefix / f"{sha}.gz"):
                raise HistoryError(f"manifest object 路径与 SHA 不匹配：{key}")
            if not isinstance(compressed, bool) or compressed != object_rel.name.endswith(".gz"):
                raise HistoryError(f"manifest 压缩标记与 object 路径不一致：{key}")
        for directory in directories:
            relative = _safe_manifest_path(directory.get("path") if isinstance(directory, dict) else None)
            key = relative.as_posix().casefold()
            if key in directory_paths or key in file_paths:
                raise HistoryError(f"manifest 含重复或冲突目录路径：{relative}")
            directory_paths.add(key)
        for file_path in file_paths:
            parts = file_path.split("/")
            if any("/".join(parts[:index]) in file_paths for index in range(1, len(parts))):
                raise HistoryError(f"manifest file path 被另一个文件占用为父目录：{file_path}")
        logical_bytes = sum(entry["size"] for entry in files)
        if manifest.get("logicalBytes") != logical_bytes:
            raise HistoryError("manifest logicalBytes 与文件条目不一致")

    def _object_path(self, sha: str, compressed: bool) -> Path:
        suffix = ".gz" if compressed else ""
        return self.objects_root / sha[:2] / f"{sha}{suffix}"

    def _stream_object(self, entry: dict[str, Any], output: BinaryIO | None = None) -> tuple[str, int]:
        rel = _safe_manifest_path(entry["blobPath"])
        blob = self.packaging_root.joinpath(*rel.parts)
        _ensure_no_reparse_ancestors(blob, self.packaging_root)
        if not blob.is_file():
            raise HistoryError(f"object 缺失：{blob}")
        digest = hashlib.sha256()
        size = 0
        try:
            source: BinaryIO
            if entry["compressed"]:
                source = gzip.open(blob, "rb")
            else:
                source = blob.open("rb")
            with source:
                while chunk := source.read(CHUNK_SIZE):
                    digest.update(chunk)
                    size += len(chunk)
                    if output is not None:
                        output.write(chunk)
        except (OSError, EOFError, gzip.BadGzipFile) as exc:
            raise HistoryError(f"object 读取/解压失败：{blob}: {exc}") from exc
        return digest.hexdigest(), size

    def _walk_tree(self, root: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
        files: list[dict[str, Any]] = []
        directories: list[dict[str, Any]] = []
        root_stat = root.stat()
        def fail_walk(error: OSError) -> None:
            raise HistoryError(f"无法完整遍历来源树：{error}")

        for current, dirnames, filenames in os.walk(
            root, topdown=True, onerror=fail_walk, followlinks=False
        ):
            current_path = Path(current)
            dirnames.sort(key=str.casefold)
            filenames.sort(key=str.casefold)
            for name in list(dirnames):
                path = current_path / name
                if _is_reparse(path):
                    raise HistoryError(f"来源树含符号链接或 reparse point：{path}")
                rel = path.relative_to(root).as_posix()
                info = path.stat()
                directories.append({"path": rel, "mtimeNs": info.st_mtime_ns})
            for name in filenames:
                path = current_path / name
                if _is_reparse(path):
                    raise HistoryError(f"来源树含符号链接或 reparse point：{path}")
                if not path.is_file():
                    raise HistoryError(f"来源中发现非普通文件：{path}")
                rel = path.relative_to(root).as_posix()
                info = path.stat()
                files.append({
                    "path": rel,
                    "sizeOnScan": info.st_size,
                    "mtimeNs": info.st_mtime_ns,
                })
        files.sort(key=lambda item: item["path"].casefold())
        directories.sort(key=lambda item: item["path"].casefold())
        return files, directories, root_stat.st_mtime_ns

    def _put_object(
        self, source: Path, expected_size: int, expected_mtime_ns: int, compress_candidate: bool
    ) -> tuple[str, str, bool, int]:
        before = source.stat()
        if before.st_size != expected_size or before.st_mtime_ns != expected_mtime_ns:
            raise HistoryError(f"来源在归档前已发生变化：{source}")
        sha, size = sha256_file(source)
        after_hash = source.stat()
        if (
            size != expected_size
            or after_hash.st_size != before.st_size
            or after_hash.st_mtime_ns != before.st_mtime_ns
        ):
            raise HistoryError(f"来源在计算 SHA-256 时发生变化：{source}")

        cached = self._verified_objects.get(sha)
        if cached is not None:
            cached_blob, cached_compressed, cached_size = cached
            cached_path = self.packaging_root.joinpath(*_safe_manifest_path(cached_blob).parts)
            if cached_path.is_file() and not _is_reparse(cached_path):
                return sha, cached_blob, cached_compressed, cached_size
            self._verified_objects.pop(sha, None)

        raw_path = self._object_path(sha, False)
        gzip_path = self._object_path(sha, True)
        for existing, is_compressed in ((raw_path, False), (gzip_path, True)):
            if existing.exists():
                existing_entry = {
                    "blobPath": existing.relative_to(self.packaging_root).as_posix(),
                    "compressed": is_compressed,
                    "sha256": sha,
                    "size": expected_size,
                }
                actual_sha, actual_size = self._stream_object(existing_entry)
                if actual_sha != sha or actual_size != expected_size:
                    raise HistoryError(f"已存在 object 校验失败，拒绝覆盖：{existing}")
                stored_size = existing.stat().st_size
                self._verified_objects[sha] = (
                    existing_entry["blobPath"], is_compressed, stored_size
                )
                return sha, existing_entry["blobPath"], is_compressed, stored_size

        staging_root = self.objects_root / ".staging"
        staging_root.mkdir(parents=True, exist_ok=True)
        fd, raw_temp_name = tempfile.mkstemp(prefix="object-", suffix=".raw.tmp", dir=staging_root)
        os.close(fd)
        raw_temp = Path(raw_temp_name)
        gzip_temp: Path | None = None
        digest = hashlib.sha256()
        copied_size = 0
        try:
            with source.open("rb") as original, raw_temp.open("wb") as raw_out:
                compressed_out: BinaryIO | None = None
                gzip_file: BinaryIO | None = None
                if compress_candidate:
                    fd, gzip_temp_name = tempfile.mkstemp(
                        prefix="object-", suffix=".gz.tmp", dir=staging_root
                    )
                    os.close(fd)
                    gzip_temp = Path(gzip_temp_name)
                    gzip_file = gzip_temp.open("wb")
                    compressed_out = gzip.GzipFile(
                        fileobj=gzip_file, mode="wb", filename="", mtime=0
                    )
                try:
                    while chunk := original.read(CHUNK_SIZE):
                        digest.update(chunk)
                        copied_size += len(chunk)
                        raw_out.write(chunk)
                        if compressed_out is not None:
                            compressed_out.write(chunk)
                finally:
                    if compressed_out is not None:
                        compressed_out.close()
                    if gzip_file is not None:
                        gzip_file.close()
            after = source.stat()
            copied_sha = digest.hexdigest()
            if (
                copied_sha != sha
                or copied_size != expected_size
                or after.st_size != before.st_size
                or after.st_mtime_ns != before.st_mtime_ns
            ):
                raise HistoryError(f"来源在归档过程中发生变化：{source}")

            use_gzip = bool(
                gzip_temp is not None
                and expected_size >= 128
                and gzip_temp.stat().st_size * 100 <= expected_size * 95
            )
            target = gzip_path if use_gzip else raw_path
            chosen_temp = gzip_temp if use_gzip else raw_temp
            target.parent.mkdir(parents=True, exist_ok=True)
            os.replace(chosen_temp, target)
            stored_entry = {
                "blobPath": target.relative_to(self.packaging_root).as_posix(),
                "compressed": use_gzip,
                "sha256": sha,
                "size": expected_size,
            }
            actual_sha, actual_size = self._stream_object(stored_entry)
            if actual_sha != sha or actual_size != expected_size:
                target.unlink(missing_ok=True)
                raise HistoryError(f"object 写入后的 SHA/长度校验失败：{target}")
            stored_size = target.stat().st_size
            self._verified_objects[sha] = (stored_entry["blobPath"], use_gzip, stored_size)
            return sha, stored_entry["blobPath"], use_gzip, stored_size
        finally:
            raw_temp.unlink(missing_ok=True)
            if gzip_temp is not None:
                gzip_temp.unlink(missing_ok=True)
            try:
                staging_root.rmdir()
            except OSError:
                pass

    @staticmethod
    def _atomic_json(path: Path, value: dict[str, Any]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
        temp_path = Path(temp_name)
        try:
            with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
                json.dump(value, stream, ensure_ascii=False, indent=2)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temp_path, path)
        finally:
            temp_path.unlink(missing_ok=True)

    def create(
        self,
        source: str | Path,
        snapshot_id: str,
        purpose: str,
        metadata: dict[str, Any] | None = None,
        *,
        keep_milestone: bool = False,
    ) -> dict[str, Any]:
        if not keep_milestone:
            raise HistoryError(
                "创建永久内容寻址 snapshot 必须显式确认 keep_milestone=True / --keep-milestone"
            )
        self._ensure_layout()
        snapshot_id = self._snapshot_id(snapshot_id)
        if not purpose.strip():
            raise HistoryError("必须填写 snapshot 用途")
        metadata = metadata or {}
        if not isinstance(metadata, dict):
            raise HistoryError("metadata 必须是 JSON object")
        try:
            json.dumps(metadata, ensure_ascii=False)
        except (TypeError, ValueError) as exc:
            raise HistoryError(f"metadata 不能序列化为 JSON：{exc}") from exc
        source_root = self._source_under_packaging(source)
        final_dir = self.snapshots_root / snapshot_id
        if final_dir.exists():
            raise HistoryError(f"snapshot 已存在，拒绝覆盖：{final_dir}")
        source_rel = source_root.relative_to(self.project_root).as_posix()
        source_files, directories, root_mtime_ns = self._walk_tree(source_root)
        stage_dir = self.snapshots_root / f".tmp-{snapshot_id}-{uuid.uuid4().hex}"
        stage_dir.mkdir()
        entries: list[dict[str, Any]] = []
        logical_bytes = 0
        compressed_entries = 0
        try:
            for scanned in source_files:
                source_path = source_root.joinpath(*_safe_manifest_path(scanned["path"]).parts)
                ext = source_path.suffix.lower()
                should_compress = ext in TEXT_EXTENSIONS and ext not in ALREADY_COMPRESSED
                sha, blob_path, compressed, stored_bytes = self._put_object(
                    source_path, scanned["sizeOnScan"], scanned["mtimeNs"], should_compress
                )
                info = source_path.stat()
                if info.st_size != scanned["sizeOnScan"] or info.st_mtime_ns != scanned["mtimeNs"]:
                    raise HistoryError(f"来源在归档期间发生变化：{source_path}")
                entries.append({
                    "path": scanned["path"],
                    "sha256": sha,
                    "size": scanned["sizeOnScan"],
                    "blobPath": blob_path,
                    "compressed": compressed,
                    "compression": "gzip" if compressed else "none",
                    "fileType": ext or "no-extension",
                    "mtimeNs": info.st_mtime_ns,
                })
                logical_bytes += scanned["sizeOnScan"]
                compressed_entries += int(compressed)
            manifest = {
                "schemaVersion": SCHEMA_VERSION,
                "snapshotId": snapshot_id,
                "purpose": purpose.strip(),
                "sourceRoot": source_rel,
                "createdAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
                "rootMtimeNs": root_mtime_ns,
                "fileCount": len(entries),
                "directoryCount": len(directories),
                "logicalBytes": logical_bytes,
                "metadata": metadata,
                "files": entries,
                "directories": directories,
            }
            self._validate_manifest_entries(manifest)
            self._atomic_json(stage_dir / "manifest.json", manifest)
            self._atomic_json(stage_dir / "metadata.json", {
                "snapshotId": snapshot_id,
                "purpose": purpose.strip(),
                "metadata": metadata,
            })
            os.replace(stage_dir, final_dir)
        except Exception:
            shutil.rmtree(stage_dir, ignore_errors=True)
            raise
        return {
            "snapshotId": snapshot_id,
            "fileCount": len(entries),
            "directoryCount": len(directories),
            "logicalBytes": logical_bytes,
            "compressedFiles": compressed_entries,
            "manifest": (final_dir / "manifest.json").relative_to(self.project_root).as_posix(),
        }

    def verify(self, snapshot_id: str) -> dict[str, Any]:
        manifest = self._load_manifest(snapshot_id)
        bytes_read = 0
        logical_bytes_verified = 0
        cache_hits = 0
        unique_shas: set[str] = set()
        for entry in manifest["files"]:
            logical_bytes_verified += entry["size"]
            unique_shas.add(entry["sha256"])
            cached = self._verified_objects.get(entry["sha256"])
            if cached is not None and cached[0] == entry["blobPath"]:
                cached_path = self.packaging_root.joinpath(
                    *_safe_manifest_path(entry["blobPath"]).parts
                )
                if cached_path.is_file() and not _is_reparse(cached_path):
                    cache_hits += 1
                    continue
                self._verified_objects.pop(entry["sha256"], None)
            actual_sha, actual_size = self._stream_object(entry)
            bytes_read += actual_size
            if actual_sha != entry["sha256"] or actual_size != entry["size"]:
                raise HistoryError(f"object SHA/长度不符：{entry['path']}")
            self._verified_objects[entry["sha256"]] = (
                entry["blobPath"], entry["compressed"],
                self.packaging_root.joinpath(*_safe_manifest_path(entry["blobPath"]).parts).stat().st_size,
            )
        return {
            "snapshotId": snapshot_id,
            "filesVerified": len(manifest["files"]),
            "objectsVerified": len(unique_shas),
            "cacheHits": cache_hits,
            "directoriesVerified": len(manifest["directories"]),
            "logicalBytes": manifest["logicalBytes"],
            "bytesRead": bytes_read,
            "logicalBytesVerified": logical_bytes_verified,
            "valid": True,
        }

    def _restore_contents(self, manifest: dict[str, Any], destination: Path) -> None:
        destination.mkdir(parents=True)
        for directory in sorted(manifest["directories"], key=lambda item: item["path"].count("/")):
            relative = _safe_manifest_path(directory["path"])
            destination.joinpath(*relative.parts).mkdir(parents=True, exist_ok=True)
        for entry in manifest["files"]:
            relative = _safe_manifest_path(entry["path"])
            output = destination.joinpath(*relative.parts)
            output.parent.mkdir(parents=True, exist_ok=True)
            with output.open("xb") as target:
                self._stream_object(entry, target)
            mtime_ns = entry.get("mtimeNs")
            if isinstance(mtime_ns, int):
                os.utime(output, ns=(mtime_ns, mtime_ns))
        for directory in sorted(
            manifest["directories"],
            key=lambda item: item["path"].count("/"),
            reverse=True,
        ):
            target = destination.joinpath(*_safe_manifest_path(directory["path"]).parts)
            mtime_ns = directory.get("mtimeNs")
            if isinstance(mtime_ns, int):
                os.utime(target, ns=(mtime_ns, mtime_ns))
        if isinstance(manifest.get("rootMtimeNs"), int):
            os.utime(destination, ns=(manifest["rootMtimeNs"], manifest["rootMtimeNs"]))

    def restore(self, snapshot_id: str, destination: str | Path) -> dict[str, Any]:
        return self._restore(snapshot_id, destination, already_verified=False)

    def _restore(
        self, snapshot_id: str, destination: str | Path, already_verified: bool
    ) -> dict[str, Any]:
        if not already_verified:
            self.verify(snapshot_id)
        manifest = self._load_manifest(snapshot_id)
        self._ensure_layout()
        final_path = self._work_destination(destination)
        final_path.parent.mkdir(parents=True, exist_ok=True)
        stage_path = final_path.parent / f".{final_path.name}.restore-{uuid.uuid4().hex}"
        try:
            self._restore_contents(manifest, stage_path)
            # Windows os.rename fails when the destination exists; unlike
            # os.replace it never replaces an existing user directory.
            os.rename(stage_path, final_path)
        except Exception:
            shutil.rmtree(stage_path, ignore_errors=True)
            raise
        return {
            "snapshotId": snapshot_id,
            "restoredTo": final_path.relative_to(self.project_root).as_posix(),
            "fileCount": len(manifest["files"]),
            "logicalBytes": manifest["logicalBytes"],
        }

    def _tree_hashes(self, root: Path) -> dict[str, tuple[str, int]]:
        _ensure_no_reparse_ancestors(root, self.packaging_root)
        if not root.is_dir():
            raise HistoryError(f"比较目标不是目录：{root}")
        output: dict[str, tuple[str, int]] = {}
        for current, dirnames, filenames in os.walk(root, topdown=True, followlinks=False):
            current_path = Path(current)
            for name in dirnames:
                if _is_reparse(current_path / name):
                    raise HistoryError(f"比较树含符号链接或 reparse point：{current_path / name}")
            for name in filenames:
                path = current_path / name
                if _is_reparse(path) or not path.is_file():
                    raise HistoryError(f"比较树含非普通文件：{path}")
                relative = path.relative_to(root).as_posix()
                output[relative] = sha256_file(path)
        return output

    def _tree_directory_paths(self, root: Path) -> set[str]:
        output: set[str] = set()
        for current, dirnames, _ in os.walk(root, topdown=True, followlinks=False):
            current_path = Path(current)
            for name in dirnames:
                path = current_path / name
                if _is_reparse(path):
                    raise HistoryError(f"比较树含符号链接或 reparse point：{path}")
                output.add(path.relative_to(root).as_posix())
        return output

    def compare(self, snapshot_id: str, original: str | Path, restored: str | Path) -> dict[str, Any]:
        manifest = self._load_manifest(snapshot_id)
        source_root = self._source_under_packaging(original)
        restored_root = self._source_under_packaging(restored, allow_work=True)
        expected = {
            item["path"]: (item["sha256"], item["size"]) for item in manifest["files"]
        }
        source_hashes = self._tree_hashes(source_root)
        restored_hashes = self._tree_hashes(restored_root)
        source_only = sorted(set(source_hashes) - set(restored_hashes))
        restored_only = sorted(set(restored_hashes) - set(source_hashes))
        source_mismatches = sorted(
            key for key in set(source_hashes) & set(expected)
            if source_hashes[key] != expected[key]
        )
        restore_mismatches = sorted(
            key for key in set(restored_hashes) & set(expected)
            if restored_hashes[key] != expected[key]
        )
        valid = (
            not source_only and not restored_only
            and not source_mismatches and not restore_mismatches
            and source_hashes == restored_hashes == expected
        )
        return {
            "snapshotId": snapshot_id,
            "originalFiles": len(source_hashes),
            "restoredFiles": len(restored_hashes),
            "manifestFiles": len(expected),
            "pathDifferences": len(source_only) + len(restored_only),
            "originalHashDifferences": len(source_mismatches),
            "restoredHashDifferences": len(restore_mismatches),
            "valid": valid,
        }

    def promote(self, snapshot_id: str, milestone_id: str, purpose: str) -> dict[str, Any]:
        self._ensure_layout()
        snapshot_id = self._snapshot_id(snapshot_id)
        milestone_id = self._snapshot_id(milestone_id)
        self.verify(snapshot_id)
        target = self.milestones_root / f"{milestone_id}.json"
        if target.exists():
            raise HistoryError(f"milestone 已存在，拒绝覆盖：{target}")
        value = {
            "schemaVersion": SCHEMA_VERSION,
            "milestoneId": milestone_id,
            "snapshotId": snapshot_id,
            "purpose": purpose.strip(),
            "createdAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
        }
        self._atomic_json(target, value)
        return {"milestoneId": milestone_id, "snapshotId": snapshot_id}

    def _referenced_objects(self) -> set[str]:
        referenced: set[str] = set()
        for manifest_path in sorted(self.snapshots_root.glob("*/manifest.json")):
            if manifest_path.parent.name.startswith(".tmp-"):
                continue
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception as exc:
                raise HistoryError(f"GC 遇到无效 snapshot manifest，停止：{manifest_path}: {exc}") from exc
            self._validate_manifest_entries(manifest)
            for entry in manifest["files"]:
                referenced.add(entry["blobPath"])
        for manifests_root in (self.milestones_root, self.releases_root):
            for reference_path in sorted(manifests_root.glob("*.json")):
                try:
                    reference = json.loads(reference_path.read_text(encoding="utf-8"))
                except Exception as exc:
                    raise HistoryError(f"GC 遇到无效引用 manifest，停止：{reference_path}: {exc}") from exc
                snapshot_id = reference.get("snapshotId")
                if snapshot_id:
                    manifest = self._load_manifest(snapshot_id)
                    for entry in manifest["files"]:
                        referenced.add(entry["blobPath"])
                for blob_path in reference.get("objects", []):
                    referenced.add(_safe_manifest_path(blob_path).as_posix())
        return referenced

    def gc(self, apply: bool = False) -> dict[str, Any]:
        self._ensure_layout()
        referenced = self._referenced_objects()
        orphaned: list[Path] = []
        for path in self.objects_root.glob("*/*"):
            if _is_reparse(path):
                raise HistoryError(f"GC 遇到符号链接或 reparse point，停止：{path}")
            if path.is_dir():
                raise HistoryError(f"GC 遇到意外嵌套目录，停止：{path}")
            if not path.is_file():
                continue
            relative = path.relative_to(self.packaging_root).as_posix()
            if relative not in referenced:
                orphaned.append(path)
        for relative in referenced:
            object_path = self.packaging_root.joinpath(*_safe_manifest_path(relative).parts)
            if not object_path.is_file() or _is_reparse(object_path):
                raise HistoryError(f"GC 遇到缺失或不安全的已引用 object，停止：{object_path}")
        orphan_bytes = sum(path.stat().st_size for path in orphaned)
        removed_bytes = 0
        if apply:
            for path in orphaned:
                removed_bytes += path.stat().st_size
                path.unlink()
            for directory in self.objects_root.iterdir():
                if directory.is_dir() and not any(directory.iterdir()):
                    directory.rmdir()
        return {
            "mode": "apply" if apply else "dry-run",
            "orphanObjects": len(orphaned),
            "orphanBytes": orphan_bytes,
            "removedObjects": len(orphaned) if apply else 0,
            "removedBytes": removed_bytes,
        }

    def report(self) -> dict[str, Any]:
        self._ensure_layout()
        manifests: list[dict[str, Any]] = []
        for manifest_path in sorted(self.snapshots_root.glob("*/manifest.json")):
            if manifest_path.parent.name.startswith(".tmp-"):
                continue
            try:
                value = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception as exc:
                raise HistoryError(f"报告遇到无效 snapshot manifest：{manifest_path}: {exc}") from exc
            self._validate_manifest_entries(value)
            manifests.append(value)
        objects = [path for path in self.objects_root.glob("*/*") if path.is_file()]
        unique: dict[str, int] = {}
        logical_bytes = 0
        compressed_files = 0
        for manifest in manifests:
            for entry in manifest["files"]:
                logical_bytes += entry["size"]
                unique.setdefault(entry["sha256"], entry["size"])
                compressed_files += int(entry["compressed"])
        unique_logical_bytes = sum(unique.values())
        physical_bytes = sum(path.stat().st_size for path in objects)
        refs = self._referenced_objects()
        orphan = [p for p in objects if p.relative_to(self.packaging_root).as_posix() not in refs]
        referenced_physical_bytes = sum(
            path.stat().st_size
            for path in objects
            if path.relative_to(self.packaging_root).as_posix() in refs
        )
        return {
            "objectCount": len(objects),
            "snapshotCount": len(manifests),
            "milestoneCount": len(list(self.milestones_root.glob("*.json"))),
            "logicalBytes": logical_bytes,
            "uniqueLogicalBytes": unique_logical_bytes,
            "casPhysicalBytes": physical_bytes,
            "shaDedupSavingsBytes": logical_bytes - unique_logical_bytes,
            "referencedCasPhysicalBytes": referenced_physical_bytes,
            "compressionSavingsBytes": unique_logical_bytes - referenced_physical_bytes,
            "compressedFileReferences": compressed_files,
            "orphanObjects": len(orphan),
            "orphanBytes": sum(path.stat().st_size for path in orphan),
            "snapshots": [
                {
                    "snapshotId": item["snapshotId"],
                    "purpose": item["purpose"],
                    "fileCount": item["fileCount"],
                    "logicalBytes": item["logicalBytes"],
                    "sourceRoot": item["sourceRoot"],
                }
                for item in manifests
            ],
        }

    def retire(
        self,
        snapshot_id: str,
        original: str | Path,
        restored: str | Path,
        confirm_retire: str,
        confirm_source: str,
    ) -> dict[str, Any]:
        snapshot_id = self._snapshot_id(snapshot_id)
        original_root = self._source_under_packaging(original)
        restored_root = self._source_under_packaging(restored, allow_work=True)
        manifest = self._load_manifest(snapshot_id)
        expected_original = (self.project_root / manifest["sourceRoot"]).resolve(strict=True)
        if original_root != expected_original:
            raise HistoryError("待退役目录必须与 snapshot manifest 记录的来源根完全一致")
        if confirm_retire != snapshot_id:
            raise HistoryError("退役确认 ID 不匹配")
        requested_source = Path(original)
        if not requested_source.is_absolute():
            requested_source = Path(requested_source.as_posix())
        normalized_source = requested_source.as_posix().replace("\\", "/")
        expected_source = manifest["sourceRoot"]
        if confirm_source.replace("\\", "/") != expected_source or normalized_source != expected_source:
            raise HistoryError(f"退役确认路径必须精确为：{expected_source}")
        verification = self.verify(snapshot_id)
        comparison = self.compare(snapshot_id, original_root, restored_root)
        if not verification["valid"] or not comparison["valid"]:
            raise HistoryError("snapshot 校验或恢复树逐文件比较未通过，拒绝退役")
        return self._retire_after_validation(snapshot_id, original_root, restored_root)

    def resume_partial_retire(
        self,
        snapshot_id: str,
        original: str | Path,
        restored: str | Path,
        confirm_retire: str,
        confirm_source: str,
    ) -> dict[str, Any]:
        snapshot_id = self._snapshot_id(snapshot_id)
        original_root = self._source_under_packaging(original)
        restored_root = self._source_under_packaging(restored, allow_work=True)
        manifest = self._load_manifest(snapshot_id)
        expected_original = (self.project_root / manifest["sourceRoot"]).resolve(strict=True)
        if original_root != expected_original:
            raise HistoryError("待恢复退役目录必须与 manifest 来源根完全一致")
        if confirm_retire != snapshot_id or confirm_source.replace("\\", "/") != manifest["sourceRoot"]:
            raise HistoryError("resume-retire 需要与 snapshot ID 和来源相符的双重确认")
        if restored_root == original_root or original_root in restored_root.parents:
            raise HistoryError("恢复目录与待退役目录存在危险包含关系")

        verification = self.verify(snapshot_id)
        expected = {
            item["path"]: (item["sha256"], item["size"]) for item in manifest["files"]
        }
        restored_hashes = self._tree_hashes(restored_root)
        if restored_hashes != expected:
            raise HistoryError("恢复树与完整 manifest 不一致，拒绝继续退役")
        remaining_hashes = self._tree_hashes(original_root)
        if not remaining_hashes or any(
            path not in expected or expected[path] != value
            for path, value in remaining_hashes.items()
        ):
            raise HistoryError("原目录残留不是 manifest 的精确内容子集，拒绝删除")
        expected_directories = {item["path"] for item in manifest["directories"]}
        remaining_directories = self._tree_directory_paths(original_root)
        if not remaining_directories.issubset(expected_directories):
            raise HistoryError("原目录残留包含 manifest 未记录目录，拒绝删除")

        _ensure_no_reparse_ancestors(original_root, self.packaging_root)
        _clear_readonly_for_deletion(original_root)
        shutil.rmtree(original_root)
        self._verified_objects.clear()
        post_delete_verification = self.verify(snapshot_id)
        if not post_delete_verification["valid"]:
            raise HistoryError("残留目录已退役，但删除后 CAS 复核失败；恢复 work 仍保留")
        shutil.rmtree(restored_root)
        return {
            "snapshotId": snapshot_id,
            "retiredResidual": manifest["sourceRoot"],
            "remainingFilesVerified": len(remaining_hashes),
            "restoreTemporaryCleaned": True,
            "casValidAfterRetirement": True,
            "logicalBytes": verification["logicalBytes"],
        }

    def _retire_after_validation(
        self, snapshot_id: str, original_root: Path, restored_root: Path
    ) -> dict[str, Any]:
        manifest = self._load_manifest(snapshot_id)
        if restored_root == original_root or original_root in restored_root.parents:
            raise HistoryError("恢复目录与待退役目录存在危险包含关系")
        _ensure_no_reparse_ancestors(original_root, self.packaging_root)
        _clear_readonly_for_deletion(original_root)
        shutil.rmtree(original_root)
        self._verified_objects.clear()
        post_delete_verification = self.verify(snapshot_id)
        if not post_delete_verification["valid"]:
            raise HistoryError("原目录已退役，但删除后 CAS 复核失败；恢复临时目录仍保留")
        shutil.rmtree(restored_root)
        return {
            "snapshotId": snapshot_id,
            "retired": manifest["sourceRoot"],
            "restoreValidation": "passed",
            "restoreTemporaryCleaned": True,
            "verifiedFiles": post_delete_verification["filesVerified"],
        }

    def migrate(
        self,
        source: str | Path,
        snapshot_id: str,
        purpose: str,
        metadata: dict[str, Any] | None = None,
        retire_source: bool = False,
        confirm_retire: str | None = None,
        confirm_source: str | None = None,
        *,
        keep_milestone: bool = False,
    ) -> dict[str, Any]:
        if not keep_milestone:
            raise HistoryError("迁移到永久历史存储必须显式指定 --keep-milestone")
        source_root = self._source_under_packaging(source)
        source_relative = source_root.relative_to(self.project_root).as_posix()
        if retire_source:
            if confirm_retire != snapshot_id or confirm_source != source_relative:
                raise HistoryError(
                    "迁移退役需要与 snapshot ID 和来源相符的 --confirm-retire / --confirm-source"
                )
        creation = self.create(source_root, snapshot_id, purpose, metadata, keep_milestone=True)
        self._verified_objects.clear()
        verification = self.verify(snapshot_id)
        restore_path = self.work_root / "restore-validation" / snapshot_id
        restoration = self._restore(snapshot_id, restore_path, already_verified=True)
        comparison = self.compare(snapshot_id, source_root, restore_path)
        if not comparison["valid"]:
            raise HistoryError(
                "迁移恢复比较失败；原目录和恢复 work 均保留供检查"
            )
        retirement = None
        if retire_source:
            retirement = self._retire_after_validation(snapshot_id, source_root, restore_path)
        return {
            "creation": creation,
            "verification": verification,
            "restoration": restoration,
            "comparison": comparison,
            "retirement": retirement,
        }


def _json_print(value: Any) -> None:
    print(json.dumps(value, ensure_ascii=False, indent=2))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, default=Path(__file__).resolve().parents[1])
    sub = parser.add_subparsers(dest="command", required=True)

    create = sub.add_parser("create", help="create a content-addressed snapshot")
    create.add_argument("--source", required=True)
    create.add_argument("--id", required=True)
    create.add_argument("--purpose", required=True)
    create.add_argument("--metadata", type=Path, help="optional UTF-8 JSON object with map/version/audit context")
    create.add_argument("--metadata-json", help="inline JSON object; mutually exclusive with --metadata")
    create.add_argument("--keep-milestone", action="store_true", required=True,
                        help="explicitly allow a durable content-addressed snapshot")

    migrate = sub.add_parser("migrate", help="create, verify, restore, compare, and optionally retire one tree")
    migrate.add_argument("--source", required=True)
    migrate.add_argument("--id", required=True)
    migrate.add_argument("--purpose", required=True)
    migrate.add_argument("--metadata", type=Path)
    migrate.add_argument("--metadata-json")
    migrate.add_argument("--keep-milestone", action="store_true", required=True,
                         help="explicitly allow a durable content-addressed snapshot")
    migrate.add_argument("--retire", action="store_true")
    migrate.add_argument("--confirm-retire")
    migrate.add_argument("--confirm-source")

    verify = sub.add_parser("verify", help="verify every referenced object")
    verify.add_argument("--id", required=True)

    restore = sub.add_parser("restore", help="restore into a new directory under .packaging/work")
    restore.add_argument("--id", required=True)
    restore.add_argument("--dest", required=True)

    compare = sub.add_parser("compare", help="compare original and restored trees against manifest hashes")
    compare.add_argument("--id", required=True)
    compare.add_argument("--original", required=True)
    compare.add_argument("--restored", required=True)

    promote = sub.add_parser("promote", help="create a durable milestone pointer")
    promote.add_argument("--id", required=True)
    promote.add_argument("--milestone", required=True)
    promote.add_argument("--purpose", required=True)

    retire = sub.add_parser("retire", help="remove one verified expanded tree after two exact confirmations")
    retire.add_argument("--id", required=True)
    retire.add_argument("--original", required=True)
    retire.add_argument("--restored", required=True)
    retire.add_argument("--confirm-retire", required=True)
    retire.add_argument("--confirm-source", required=True)

    resume_retire = sub.add_parser(
        "resume-retire",
        help="finish cleanup after an interrupted retirement, only if every remainder is an exact manifest subset",
    )
    resume_retire.add_argument("--id", required=True)
    resume_retire.add_argument("--original", required=True)
    resume_retire.add_argument("--restored", required=True)
    resume_retire.add_argument("--confirm-retire", required=True)
    resume_retire.add_argument("--confirm-source", required=True)

    sub.add_parser("report", help="summarize objects and snapshots")

    gc = sub.add_parser("gc", help="list unreferenced objects; deletion requires --apply")
    gc.add_argument("--apply", action="store_true")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    store = HistoryStore(args.project_root)
    try:
        if args.command == "create":
            metadata = {}
            if args.metadata and args.metadata_json:
                raise HistoryError("请只指定 --metadata 或 --metadata-json 之一")
            if args.metadata:
                try:
                    metadata = json.loads(args.metadata.read_text(encoding="utf-8"))
                except (OSError, UnicodeError, json.JSONDecodeError) as exc:
                    raise HistoryError(f"无法读取 metadata JSON：{exc}") from exc
            elif args.metadata_json:
                try:
                    metadata = json.loads(args.metadata_json)
                except json.JSONDecodeError as exc:
                    raise HistoryError(f"--metadata-json 不是有效 JSON：{exc}") from exc
            if not isinstance(metadata, dict):
                raise HistoryError("metadata 必须是 JSON object")
            result = store.create(args.source, args.id, args.purpose, metadata, keep_milestone=args.keep_milestone)
        elif args.command == "migrate":
            metadata = {}
            if args.metadata and args.metadata_json:
                raise HistoryError("请只指定 --metadata 或 --metadata-json 之一")
            if args.metadata:
                try:
                    metadata = json.loads(args.metadata.read_text(encoding="utf-8"))
                except (OSError, UnicodeError, json.JSONDecodeError) as exc:
                    raise HistoryError(f"无法读取 metadata JSON：{exc}") from exc
            elif args.metadata_json:
                try:
                    metadata = json.loads(args.metadata_json)
                except json.JSONDecodeError as exc:
                    raise HistoryError(f"--metadata-json 不是有效 JSON：{exc}") from exc
            if not isinstance(metadata, dict):
                raise HistoryError("metadata 必须是 JSON object")
            result = store.migrate(
                args.source,
                args.id,
                args.purpose,
                metadata,
                args.retire,
                args.confirm_retire,
                args.confirm_source,
                keep_milestone=args.keep_milestone,
            )
        elif args.command == "verify":
            result = store.verify(args.id)
        elif args.command == "restore":
            result = store.restore(args.id, args.dest)
        elif args.command == "compare":
            result = store.compare(args.id, args.original, args.restored)
        elif args.command == "promote":
            result = store.promote(args.id, args.milestone, args.purpose)
        elif args.command == "retire":
            result = store.retire(
                args.id, args.original, args.restored, args.confirm_retire, args.confirm_source
            )
        elif args.command == "resume-retire":
            result = store.resume_partial_retire(
                args.id, args.original, args.restored, args.confirm_retire, args.confirm_source
            )
        elif args.command == "report":
            result = store.report()
        elif args.command == "gc":
            result = store.gc(apply=args.apply)
        else:
            raise HistoryError(f"未知命令：{args.command}")
    except (HistoryError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    _json_print(result)
    if isinstance(result, dict) and result.get("valid") is False:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
