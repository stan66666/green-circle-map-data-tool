"""Managed temporary workspaces and rebuildable cache for .packaging.

The manager deliberately ignores every legacy/unmarked directory. Deletion is
limited to direct children carrying a valid lifecycle marker under the two
managed roots created by this module.
"""

from __future__ import annotations

import argparse
import atexit
import contextlib
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import uuid
from typing import Any


SCHEMA_VERSION = 1
FAILED_WORKSPACE_LIMIT = 3
FAILED_WORKSPACE_TTL_DAYS = 14
RUNNING_WORKSPACE_TTL_DAYS = 7
CACHE_TTL_DAYS = 30
GIB = 1024 ** 3
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")
MARKER_NAME = ".lifecycle.json"


class LifecycleError(RuntimeError):
    pass


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso(value: dt.datetime) -> str:
    return value.astimezone(dt.timezone.utc).isoformat()


def parse_time(value: Any) -> dt.datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return dt.datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(dt.timezone.utc)
    except ValueError:
        return None


def _filesystem_path(path: Path | str) -> str:
    value = os.fspath(path)
    if os.name != "nt" or value.startswith("\\\\?\\"):
        return value
    value = os.path.abspath(value)
    if value.startswith("\\\\"):
        return "\\\\?\\UNC\\" + value[2:]
    return "\\\\?\\" + value


def _is_reparse(path: Path) -> bool:
    try:
        info = os.lstat(_filesystem_path(path))
    except FileNotFoundError:
        return False
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    )


def _assert_plain_tree(root: Path) -> None:
    """Fail closed if a managed tree contains symlinks/junctions/reparse points."""
    if _is_reparse(root):
        raise LifecycleError(f"拒绝访问 reparse 路径：{root}")
    walk_root = Path(_filesystem_path(root))
    if not os.path.isdir(str(walk_root)):
        raise LifecycleError(f"目录不存在：{root}")
    for current, directories, files in os.walk(walk_root, topdown=True, followlinks=False):
        current_path = Path(current)
        for name in directories + files:
            item = current_path / name
            if _is_reparse(item):
                raise LifecycleError(f"托管目录包含 reparse 路径，已停止：{item}")


def _assert_no_reparse_ancestors(path: Path, stop: Path) -> None:
    stop = stop.resolve()
    candidate = path.absolute()
    ancestors = [candidate, *candidate.parents]
    if stop not in ancestors:
        raise LifecycleError(f"路径不属于项目根：{path}")
    for item in ancestors[:ancestors.index(stop) + 1]:
        if _is_reparse(item):
            raise LifecycleError(f"路径祖先包含 reparse point：{item}")


def _atomic_json(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{uuid.uuid4().hex}.tmp")
    try:
        with temporary.open("w", encoding="utf-8", newline="\n") as stream:
            json.dump(value, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        with contextlib.suppress(FileNotFoundError):
            temporary.unlink()


def _safe_child(root: Path, child: Path) -> Path:
    root = root.absolute()
    _assert_no_reparse_ancestors(root, Path(root.anchor))
    _assert_no_reparse_ancestors(child, root)
    root = root.resolve()
    if _is_reparse(child) or _is_reparse(child.parent):
        raise LifecycleError(f"拒绝 reparse 路径：{child}")
    resolved = child.resolve(strict=True)
    try:
        relative = resolved.relative_to(root)
    except ValueError as exc:
        raise LifecycleError(f"路径越界：{child}") from exc
    if len(relative.parts) != 1:
        raise LifecycleError(f"操作对象必须是托管根的直接子目录：{child}")
    return resolved


def _tree_digest(root: Path) -> tuple[str, int, int, list[dict[str, Any]]]:
    _assert_plain_tree(root)
    walk_root = Path(_filesystem_path(root))
    digest = hashlib.sha256()
    entries: list[dict[str, Any]] = []
    total = 0
    for current, directories, files in os.walk(walk_root, topdown=True, followlinks=False):
        directories.sort()
        files.sort()
        current_path = Path(current)
        for name in directories:
            rel = (current_path / name).relative_to(walk_root).as_posix() + "/"
            digest.update(b"D\0" + rel.encode("utf-8") + b"\0")
        for name in files:
            file_path = current_path / name
            rel = file_path.relative_to(walk_root).as_posix()
            file_hash = hashlib.sha256()
            size = 0
            with open(_filesystem_path(file_path), "rb") as stream:
                while chunk := stream.read(1024 * 1024):
                    file_hash.update(chunk)
                    size += len(chunk)
            hexdigest = file_hash.hexdigest()
            digest.update(b"F\0" + rel.encode("utf-8") + b"\0" + hexdigest.encode("ascii") + b"\0")
            total += size
            entries.append({"path": rel, "size": size, "sha256": hexdigest})
    return digest.hexdigest(), total, len(entries), entries


class StorageLifecycle:
    def __init__(self, project_root: Path | str):
        self.project_root = Path(project_root).resolve()
        self.packaging_root = self.project_root / ".packaging"
        self.work_root = self.packaging_root / "work" / "managed"
        self.cache_root = self.packaging_root / "cache" / "managed"
        self.events_root = self.packaging_root / "audits" / "workspace-events"

    def _ensure_managed_roots(self) -> None:
        _assert_no_reparse_ancestors(self.packaging_root, self.project_root)
        self.packaging_root.mkdir(parents=True, exist_ok=True)
        _assert_no_reparse_ancestors(self.work_root, self.project_root)
        self.work_root.mkdir(parents=True, exist_ok=True)
        _assert_no_reparse_ancestors(self.cache_root, self.project_root)
        self.cache_root.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def _validate_id(value: str) -> str:
        if not ID_RE.fullmatch(value) or value in {".", ".."}:
            raise LifecycleError(f"不安全的 workspace id：{value!r}")
        return value

    def _read_marker(self, directory: Path, expected_kind: str | None = None) -> dict[str, Any]:
        marker = directory / MARKER_NAME
        _assert_plain_tree(directory)
        if _is_reparse(marker) or not marker.is_file():
            raise LifecycleError(f"缺少有效生命周期标记：{directory}")
        try:
            value = json.loads(marker.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise LifecycleError(f"生命周期标记损坏：{marker}") from exc
        if (value.get("schemaVersion") != SCHEMA_VERSION
                or value.get("workspaceId") != directory.name
                or value.get("state") not in {"running", "failed", "succeeded", "ready"}
                or value.get("kind") not in {"TEMP", "CACHE"}
                or (expected_kind and value.get("kind") != expected_kind)):
            raise LifecycleError(f"生命周期标记字段无效：{marker}")
        return value

    def begin(self, purpose: str, workspace_id: str | None = None) -> dict[str, str]:
        if not purpose.strip():
            raise LifecycleError("workspace purpose 不能为空")
        self._ensure_managed_roots()
        workspace_id = self._validate_id(workspace_id or (
            "task-" + utc_now().strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:8]
        ))
        directory = self.work_root / workspace_id
        _safe_child(self.work_root, directory) if directory.exists() else None
        directory.mkdir(exist_ok=False)
        data = directory / "data"
        data.mkdir()
        now = utc_now()
        _atomic_json(directory / MARKER_NAME, {
            "schemaVersion": SCHEMA_VERSION,
            "workspaceId": workspace_id,
            "kind": "TEMP",
            "state": "running",
            "purpose": purpose.strip(),
            "createdAt": iso(now),
            "updatedAt": iso(now),
            "expiresAt": None,
            "payloadDirectory": "data",
        })
        return {"workspaceId": workspace_id, "directory": str(directory), "path": str(data)}

    def _event(self, marker: dict[str, Any], event: str) -> None:
        self.events_root.mkdir(parents=True, exist_ok=True)
        event_id = marker["workspaceId"] + "-" + uuid.uuid4().hex[:6]
        _atomic_json(self.events_root / f"{event_id}.json", {
            "schemaVersion": SCHEMA_VERSION,
            "workspaceId": marker["workspaceId"],
            "purpose": marker.get("purpose"),
            "event": event,
            "createdAt": iso(utc_now()),
            "payloadBytes": marker.get("payloadBytes", 0),
            "milestoneId": marker.get("milestoneId"),
        })

    def finish(
        self,
        workspace_id: str,
        succeeded: bool,
        keep_milestone: bool = False,
        snapshot_id: str | None = None,
        milestone_id: str | None = None,
        purpose: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        workspace_id = self._validate_id(workspace_id)
        directory = _safe_child(self.work_root, self.work_root / workspace_id)
        marker = self._read_marker(directory, "TEMP")
        if marker["state"] != "running":
            raise LifecycleError(f"workspace 不是 running 状态：{workspace_id}")
        if keep_milestone and not (succeeded and snapshot_id and milestone_id):
            raise LifecycleError("只有成功任务可显式保留，且必须提供 snapshot_id 和 milestone_id")
        data_root = directory / marker["payloadDirectory"]
        _assert_plain_tree(data_root)
        digest, payload_bytes, file_count, _ = _tree_digest(data_root)
        now = utc_now()
        marker.update(updatedAt=iso(now), payloadBytes=payload_bytes, payloadFileCount=file_count,
                      payloadSha256=digest)
        if keep_milestone:
            # Import only on explicit preservation; ordinary tasks never create history snapshots.
            from packaging_history import HistoryStore

            store = HistoryStore(self.project_root)
            creation = store.create(
                data_root, snapshot_id or "", purpose or marker["purpose"],
                metadata or {}, keep_milestone=True,
            )
            promotion = store.promote(snapshot_id or "", milestone_id or "", purpose or marker["purpose"])
            marker.update(milestoneId=milestone_id, snapshotId=snapshot_id,
                          snapshotLogicalBytes=creation["logicalBytes"])
        else:
            creation = None
            promotion = None
        if succeeded:
            marker.update(state="succeeded", completedAt=iso(now))
            _atomic_json(directory / MARKER_NAME, marker)
            self._event(marker, "milestone-kept" if keep_milestone else "success-auto-retired")
            _safe_remove_tree(self.work_root, directory)
            return {"workspaceId": workspace_id, "state": "succeeded", "removed": True,
                    "milestone": promotion, "snapshot": creation}
        marker.update(state="failed", completedAt=iso(now),
                      expiresAt=iso(now + dt.timedelta(days=FAILED_WORKSPACE_TTL_DAYS)))
        _atomic_json(directory / MARKER_NAME, marker)
        self._event(marker, "failure-retained")
        self._prune_failed_workspaces()
        return {"workspaceId": workspace_id, "state": "failed", "removed": False,
                "expiresAt": marker["expiresAt"]}

    def _managed_directories(self, root: Path):
        if not root.exists():
            return
        if _is_reparse(root):
            raise LifecycleError(f"托管根目录是 reparse 路径：{root}")
        for item in root.iterdir():
            if item.is_dir() and not _is_reparse(item):
                yield item

    def _prune_failed_workspaces(self) -> list[str]:
        failed = []
        for directory in self._managed_directories(self.work_root) or []:
            try:
                marker = self._read_marker(directory, "TEMP")
            except LifecycleError:
                continue
            if marker.get("state") == "failed":
                failed.append((parse_time(marker.get("completedAt")) or dt.datetime.min.replace(tzinfo=dt.timezone.utc), directory))
        failed.sort(key=lambda item: item[0], reverse=True)
        removed: list[str] = []
        for _, directory in failed[FAILED_WORKSPACE_LIMIT:]:
            _safe_remove_tree(self.work_root, directory)
            removed.append(directory.name)
        return removed

    def cleanup(self, execute: bool = False) -> dict[str, Any]:
        candidates: list[dict[str, Any]] = []
        now = utc_now()
        for root, kind in ((self.work_root, "TEMP"), (self.cache_root, "CACHE")):
            for directory in self._managed_directories(root) or []:
                try:
                    marker = self._read_marker(directory, kind)
                except LifecycleError:
                    continue
                expires = parse_time(marker.get("expiresAt"))
                stale_running = (kind == "TEMP" and marker.get("state") == "running"
                                 and (parse_time(marker.get("updatedAt")) or now)
                                 <= now - dt.timedelta(days=RUNNING_WORKSPACE_TTL_DAYS))
                expired = expires is not None and expires <= now
                successful_remnant = kind == "TEMP" and marker.get("state") == "succeeded"
                if (kind == "CACHE" and expired) or (
                        kind == "TEMP" and (expired or stale_running or successful_remnant)):
                    try:
                        _, size, _, _ = _tree_digest(directory)
                    except LifecycleError:
                        continue
                    candidates.append({"path": str(directory), "kind": kind,
                                       "workspaceId": directory.name, "bytes": size,
                                       "reason": "expired" if expired else
                                       "successful-remnant" if successful_remnant else "stale-running"})
        removed = []
        if execute:
            for candidate in candidates:
                target = Path(candidate["path"])
                root = self.work_root if candidate["kind"] == "TEMP" else self.cache_root
                exact = _safe_child(root, target)
                _safe_remove_tree(root, exact)
                removed.append(candidate["workspaceId"])
        return {"mode": "execute" if execute else "dry-run", "candidates": candidates,
                "candidateBytes": sum(item["bytes"] for item in candidates),
                "removed": removed}

    def cache_store(self, workspace_id: str, relative_source: str, identity: dict[str, Any]) -> dict[str, Any]:
        """Store a workspace result under a versioned content identity; never overwrite conflicts."""
        if not isinstance(identity, dict):
            raise LifecycleError("cache identity 必须是对象")
        required_identity = ("sourceMapSha256", "parserVersion", "parserConfigVersion",
                             "factSchemaVersion", "domainAdapterVersion")
        missing = [key for key in required_identity if key not in identity or identity[key] in (None, "")]
        if missing:
            raise LifecycleError(f"cache identity 缺少必需字段：{', '.join(missing)}")
        if not isinstance(identity["sourceMapSha256"], str) or not re.fullmatch(
                r"[0-9a-fA-F]{64}", identity["sourceMapSha256"]):
            raise LifecycleError("sourceMapSha256 必须是 64 位 SHA-256")
        workspace_id = self._validate_id(workspace_id)
        directory = _safe_child(self.work_root, self.work_root / workspace_id)
        marker = self._read_marker(directory, "TEMP")
        if marker.get("state") != "running":
            raise LifecycleError("cache 只能由运行中的 workspace 生成")
        source_input = directory / marker["payloadDirectory"] / relative_source
        _assert_no_reparse_ancestors(source_input, directory)
        if _is_reparse(source_input):
            raise LifecycleError("cache source 不能是 reparse point")
        source = source_input.resolve(strict=True)
        source_root = (directory / marker["payloadDirectory"]).resolve()
        if source_root not in source.parents and source != source_root:
            raise LifecycleError("cache source 越出 workspace")
        if not source.is_dir() or _is_reparse(source):
            raise LifecycleError("cache source 必须是普通目录")
        _assert_plain_tree(source)
        identity_json = json.dumps(identity, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        identity_hash = hashlib.sha256(identity_json.encode("utf-8")).hexdigest()
        payload_hash, payload_bytes, file_count, files = _tree_digest(source)
        target = self.cache_root / identity_hash
        if target.exists():
            existing = self._read_marker(target, "CACHE")
            if existing.get("identitySha256") != identity_hash or existing.get("payloadSha256") != payload_hash:
                raise LifecycleError("相同 cache identity 已存在不同内容，拒绝覆盖")
            return {"cacheId": identity_hash, "path": str(target / "payload"), "reused": True,
                    "bytes": payload_bytes}
        target.mkdir(parents=True)
        try:
            shutil.copytree(source, target / "payload")
            _atomic_json(target / MARKER_NAME, {
                "schemaVersion": SCHEMA_VERSION, "workspaceId": identity_hash,
                "kind": "CACHE", "state": "ready", "identity": identity,
                "identitySha256": identity_hash, "payloadSha256": payload_hash,
                "payloadBytes": payload_bytes, "payloadFileCount": file_count,
                "files": files, "createdAt": iso(utc_now()),
                "expiresAt": iso(utc_now() + dt.timedelta(days=CACHE_TTL_DAYS)),
            })
        except Exception:
            _safe_remove_tree(self.cache_root, target)
            raise
        return {"cacheId": identity_hash, "path": str(target / "payload"), "reused": False,
                "bytes": payload_bytes}

    def status(self) -> dict[str, Any]:
        def size_tree(directory: Path) -> int:
            if not directory.exists() or _is_reparse(directory):
                return 0
            total = 0
            walk_root = Path(_filesystem_path(directory))
            for current, dirs, files in os.walk(walk_root, followlinks=False):
                current_path = Path(current)
                dirs[:] = [name for name in dirs if not _is_reparse(current_path / name)]
                for name in files:
                    path = current_path / name
                    if not _is_reparse(path):
                        with contextlib.suppress(OSError):
                            total += os.stat(_filesystem_path(path)).st_size
            return total

        roots = {}
        for name, path in (("project", self.project_root), ("packaging", self.packaging_root),
                           ("work", self.packaging_root / "work"), ("managedWork", self.work_root),
                           ("cache", self.packaging_root / "cache"), ("managedCache", self.cache_root),
                           ("milestones", self.packaging_root / "milestones"),
                           ("releases", self.packaging_root / "release"),
                           ("audits", self.packaging_root / "audits")):
            roots[name] = size_tree(path)
        largest = []
        if self.packaging_root.exists() and not _is_reparse(self.packaging_root):
            for child in self.packaging_root.iterdir():
                if child.is_dir() and not _is_reparse(child):
                    largest.append({"path": str(child.relative_to(self.project_root)), "bytes": size_tree(child)})
        largest.sort(key=lambda item: item["bytes"], reverse=True)
        managed = []
        for root in (self.work_root, self.cache_root):
            for directory in self._managed_directories(root) or []:
                try:
                    marker = self._read_marker(directory)
                except LifecycleError:
                    continue
                managed.append({"workspaceId": directory.name, "kind": marker["kind"],
                                "state": marker["state"], "purpose": marker.get("purpose"),
                                "createdAt": marker.get("createdAt"), "expiresAt": marker.get("expiresAt"),
                                "bytes": size_tree(directory)})
        managed.sort(key=lambda item: item.get("createdAt") or "", reverse=True)
        packaging_size = roots["packaging"]
        threshold = "normal"
        if packaging_size >= 4 * GIB:
            threshold = "high"
        elif packaging_size >= 3 * GIB:
            threshold = "warning"
        elif packaging_size >= 2 * GIB:
            threshold = "caution"
        return {"bytes": roots, "packagingThreshold": threshold,
                "largestPackagingDirectories": largest[:10], "recentManagedWorkspaces": managed[:20],
                "retention": {"failedWorkspaceLimit": FAILED_WORKSPACE_LIMIT,
                              "failedWorkspaceTtlDays": FAILED_WORKSPACE_TTL_DAYS,
                              "staleRunningTtlDays": RUNNING_WORKSPACE_TTL_DAYS,
                              "cacheTtlDays": CACHE_TTL_DAYS}}


def _safe_remove_tree(root: Path, target: Path) -> None:
    exact = _safe_child(root, target)
    _assert_plain_tree(exact)
    exact_filesystem_path = _filesystem_path(exact)
    exact_normalized = os.path.normcase(os.path.abspath(exact_filesystem_path))

    def retry_readonly(function, failing_path, error):
        candidate = os.path.normcase(os.path.abspath(os.fspath(failing_path)))
        try:
            common = os.path.commonpath((exact_normalized, candidate))
        except ValueError as exc:
            raise LifecycleError(f"拒绝删除托管目录之外的路径：{failing_path}") from exc
        if common != exact_normalized:
            raise LifecycleError(f"拒绝删除托管目录之外的路径：{failing_path}")
        if _is_reparse(Path(failing_path)):
            raise LifecycleError(f"托管目录出现 reparse 路径，已停止：{failing_path}")
        mode = os.stat(failing_path, follow_symlinks=False).st_mode
        os.chmod(failing_path, mode | stat.S_IWRITE, follow_symlinks=False)
        function(failing_path)

    shutil.rmtree(exact_filesystem_path, onexc=retry_readonly)


class TaskWorkspace:
    """Context manager: success is retired; failure is retained under bounded policy."""

    def __init__(self, project_root: Path | str, purpose: str, workspace_id: str | None = None,
                 auto_finish_on_exit: bool = False):
        self.manager = StorageLifecycle(project_root)
        self.info = self.manager.begin(purpose, workspace_id)
        self.path = Path(self.info["path"])
        self._closed = False
        self._exit_handler = self._finish_failed_at_exit if auto_finish_on_exit else None
        if self._exit_handler:
            atexit.register(self._exit_handler)

    @property
    def workspace_id(self) -> str:
        return self.info["workspaceId"]

    def finish(self, succeeded: bool = True, **milestone: Any) -> dict[str, Any]:
        if self._closed:
            return {"workspaceId": self.workspace_id, "alreadyFinished": True}
        result = self.manager.finish(self.workspace_id, succeeded, **milestone)
        self._closed = True
        if self._exit_handler:
            atexit.unregister(self._exit_handler)
        return result

    def _finish_failed_at_exit(self) -> None:
        if not self._closed:
            with contextlib.suppress(Exception):
                self.finish(succeeded=False)

    def __enter__(self) -> "TaskWorkspace":
        return self

    def __exit__(self, exc_type, exc, traceback) -> bool:
        self.finish(succeeded=exc_type is None)
        return False


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=".packaging 托管临时工作区与可重建缓存生命周期")
    parser.add_argument("--project-root", type=Path, default=Path(__file__).resolve().parents[1])
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="只读统计项目和 .packaging 容量")
    cleanup = sub.add_parser("cleanup", help="只处理过期且标记有效的 TEMP/CACHE 项")
    cleanup.add_argument("--execute", action="store_true", help="实际删除 dry-run 列出的托管项")
    begin = sub.add_parser("begin", help="创建唯一临时 workspace")
    begin.add_argument("--purpose", required=True)
    begin.add_argument("--id")
    finish = sub.add_parser("finish", help="结束一个托管 workspace")
    finish.add_argument("--id", required=True)
    finish.add_argument("--state", choices=("success", "failure"), required=True)
    finish.add_argument("--keep-milestone", action="store_true")
    finish.add_argument("--snapshot-id")
    finish.add_argument("--milestone-id")
    finish.add_argument("--purpose")
    finish.add_argument("--metadata-json")
    cache = sub.add_parser("cache-store", help="将 workspace 产物按身份散列登记为可重建缓存")
    cache.add_argument("--id", required=True)
    cache.add_argument("--source", required=True, help="workspace/data 下的相对目录")
    cache.add_argument("--identity-json", required=True,
                       help="含 map SHA、parser/config、fact schema 和 domain adapter 版本的 JSON object")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    manager = StorageLifecycle(args.project_root)
    try:
        if args.command == "status":
            result = manager.status()
        elif args.command == "cleanup":
            result = manager.cleanup(execute=args.execute)
        elif args.command == "begin":
            result = manager.begin(args.purpose, args.id)
        elif args.command == "finish":
            metadata = json.loads(args.metadata_json) if args.metadata_json else {}
            if not isinstance(metadata, dict):
                raise LifecycleError("metadata-json 必须是 JSON object")
            result = manager.finish(
                args.id, args.state == "success", keep_milestone=args.keep_milestone,
                snapshot_id=args.snapshot_id, milestone_id=args.milestone_id,
                purpose=args.purpose, metadata=metadata,
            )
        else:
            identity = json.loads(args.identity_json)
            if not isinstance(identity, dict):
                raise LifecycleError("identity-json 必须是 JSON object")
            result = manager.cache_store(args.id, args.source, identity)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (LifecycleError, ValueError, OSError) as exc:
        print(f"storage lifecycle: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
