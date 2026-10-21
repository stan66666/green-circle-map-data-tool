"""A1 sidecar ledger. No gameplay interpretation or Common Fact mutation."""
from __future__ import annotations

import contextlib
import contextvars
import hashlib
import json
import os
import re
import shutil
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
import coverage_storage as storage

SCHEMA_VERSION = 1
BUILDER_VERSION = "a1-1"
STATUSES = {"started", "success", "partial", "read_failed", "parse_failed", "unsupported",
            "not_attempted", "outcome_unobserved", "interrupted"}
CURRENT = contextvars.ContextVar("coverage_ledger", default=None)


class LedgerWriteError(OSError):
    """Must never be swallowed by legacy parser fallback handlers."""


def stamp():
    return datetime.now(timezone.utc).isoformat()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_hash(path):
    digest = hashlib.sha256()
    with storage.open_binary(path) as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    try:
        with temporary.open("w", encoding="utf-8", newline="\n") as stream:
            json.dump(value, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        for retry in range(6):
            try:
                os.replace(temporary, path)
                break
            except PermissionError:
                if retry == 5:
                    raise
                time.sleep(0.02 * (retry + 1))
    finally:
        temporary.unlink(missing_ok=True)


def safe_path(root, relative):
    root = Path(root).resolve()
    relative = Path(relative)
    if relative.is_absolute() or ".." in relative.parts or ":" in str(relative):
        raise ValueError("unsafe_reference_path")
    candidate = root / relative
    for ancestor in [candidate, *candidate.parents]:
        if ancestor == root:
            break
        if ancestor.is_symlink() or (ancestor.exists() and getattr(ancestor, "is_junction", lambda: False)()):
            raise ValueError("reference_reparse_point")
    candidate = candidate.resolve()
    candidate.relative_to(root)
    return candidate


def read_jsonl(path):
    rows, errors = [], []
    for number, line in enumerate(storage.read_bytes(path).splitlines(), 1):
        try:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError("record is not an object")
            rows.append(row)
        except (ValueError, UnicodeError) as exc:
            errors.append({"line": number, "reason": "jsonl_corrupt", "diagnostic": str(exc)})
    return rows, errors


def evidence_path(directory, reference, snapshot_id):
    """Match the desktop's SHA-only fallback for repository source filenames."""
    path = safe_path(directory, reference)
    source_sha = str(snapshot_id).removeprefix('map:')
    if not re.fullmatch(r'[a-f0-9]{64}', source_sha):
        return path
    if path.exists():
        if re.fullmatch(r'source[/\\].+\.w3[xm]', reference, re.I) and file_hash(path) != source_sha:
            raise ValueError('original_map_hash_mismatch')
        return path
    if not re.fullmatch(r'source/' + source_sha + r'\.w3[xm]', reference):
        return path
    source = safe_path(directory, 'source')
    for candidate in sorted(source.iterdir()):
        if candidate.is_file() and candidate.suffix.lower() in {'.w3x', '.w3m'}:
            candidate = safe_path(directory, 'source/' + candidate.name)
            if file_hash(candidate) == source_sha:
                return candidate
    return path


class CoverageLedger:
    def __init__(self, map_directory, source, expected_sha=None, parser_identity=None, mode="parse"):
        self.map_directory = Path(map_directory).resolve()
        self.root = self.map_directory / "artifacts" / "coverage"
        self.run_id = uuid.uuid4().hex
        self.run = self.root / "runs" / self.run_id
        self.run.mkdir(parents=True)
        for folder in ("blobs", "text", "legacy_evidence"):
            (self.run / folder).mkdir()
        for name in ("evidence", "processing_results", "diagnostics"):
            (self.run / (name + ".jsonl")).touch()
        self.members, self.evidence, self.pending = [], {}, {}
        self.paths = {}
        self.named_evidence = {}
        self.identity = parser_identity
        self.manifest = {"schemaVersion": SCHEMA_VERSION, "builderVersion": BUILDER_VERSION,
                         "runId": self.run_id, "snapshotId": None, "parserIdentity": parser_identity,
                         "mode": mode, "status": "running", "startedAt": stamp(),
                         "sourceSha256": expected_sha, "observationScope": "source_members_and_registered_attempts"}
        self.save()
        receipt_attempt = self.event("receive", "source_receipt", "started", reason="source_received")
        try:
            source = Path(source)
            digest = file_hash(source)
            self.manifest.update(snapshotId="map:" + digest, sourceSha256=digest)
            # External inputs are copied once; no TEMP/working references survive.
            try:
                relative = source.resolve().relative_to(self.map_directory)
                if relative.parts[0] != "source":
                    raise ValueError("not_repository_source")
                persistent = source
            except ValueError:
                persistent = self.map_directory / "source" / (digest + ".w3x")
                persistent.parent.mkdir(parents=True, exist_ok=True)
                if not persistent.exists():
                    shutil.copyfile(source, persistent)
                if file_hash(persistent) != digest:
                    raise ValueError("source_copy_hash_mismatch")
            self.source = persistent.resolve()
            member = self.member("map_root", source.name, "root")
            member.update(readStatus="read_ok", hash={"stored": digest})
            evidence = self.add_reference(member, self.source, 0, self.source.stat().st_size, "stored_bytes")
            self.root_evidence = evidence["evidenceId"]
            self.event("receive", "source_receipt", "success", attempt_id=receipt_attempt, inputs=[self.root_evidence], output_count=1)
            if expected_sha and expected_sha.lower() != digest:
                raise ValueError("地图 SHA-256 与登记记录不一致：source_hash_mismatch")
            self.save()
        except BaseException as exc:
            if not self.members:
                member = self.member("map_root", Path(source).name, "root")
                member["readStatus"] = "read_failed"
            self.event("receive", "source_receipt", "read_failed", attempt_id=receipt_attempt, error=exc)
            self.finish("failed")
            raise

    def save(self):
        atomic_json(self.run / "source_inventory.json", {"schemaVersion": 1,
                    "snapshotId": self.manifest["snapshotId"], "members": self.members})
        serialized = json.dumps(self.manifest, sort_keys=True)
        if getattr(self, "_last_manifest", None) != serialized:
            atomic_json(self.run / "manifest.json", self.manifest)
            self._last_manifest = serialized

    def append(self, name, row):
        try:
            with (self.run / (name + ".jsonl")).open("a", encoding="utf-8", newline="\n") as stream:
                stream.write(json.dumps(row, ensure_ascii=False) + "\n")
                stream.flush()
                os.fsync(stream.fileno())
        except OSError as exc:
            raise LedgerWriteError(str(exc)) from exc

    def member(self, kind, name, locator, *, persist=True):
        identity = sha((str(self.manifest["snapshotId"]) + ":" + str(locator)).encode())
        member = {"snapshotId": self.manifest["snapshotId"], "memberId": "member:" + identity,
                  "sourceKind": kind, "sourceName": name, "archiveLocator": locator,
                  "discoveryStatus": "discovered" if name else "name_unknown",
                  "readStatus": "not_attempted", "hash": {}, "diagnosticIds": []}
        self.members.append(member)
        if persist:
            self.save()
        return member

    def add_reference(self, member, path, start, end, kind, parse_status="not_attempted"):
        path = Path(path).resolve()
        relative = path.relative_to(self.map_directory).as_posix()
        safe_path(self.map_directory, relative)
        size = path.stat().st_size
        if not 0 <= start <= end <= size:
            raise ValueError("byte_reference_out_of_bounds")
        with path.open("rb") as stream:
            stream.seek(start)
            digest = sha(stream.read(end - start))
        reference = {"path": relative, "start": start, "end": end}
        evidence_id = "evidence:" + sha((member["memberId"] + kind + digest).encode())
        record = {"evidenceId": evidence_id, "snapshotId": self.manifest["snapshotId"],
                  "source": {"memberId": member["memberId"], "sourceName": member["sourceName"]},
                  "evidenceKind": kind, "rawBytesRef": reference, "location": {"byteStart": start, "byteEnd": end},
                  "rawHash": digest, "parserIdentity": self.identity, "parseStatus": parse_status,
                  "diagnosticIds": []}
        if evidence_id not in self.evidence:
            self.append("evidence", record)
            self.evidence[evidence_id] = record
        self.paths[str(path)] = evidence_id
        member.setdefault("evidenceIds", []).append(evidence_id)
        if kind == "stored_bytes":
            member["rawBytesRef"] = reference
        return record

    def bytes_evidence(self, member, data, kind="decoded_bytes"):
        digest = sha(data)
        path = self.run / "blobs" / digest
        if not path.exists():
            with path.open("xb") as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
        return self.add_reference(member, path, 0, len(data), kind)

    def path_input(self, path):
        path = Path(path)
        normalized = path.name.replace("__", "/").lower()
        if normalized in self.named_evidence and path.is_file():
            candidate = self.named_evidence[normalized]
            if file_hash(path) == self.evidence[candidate]["rawHash"]:
                return candidate
        if str(path.resolve()) in self.paths:
            return self.paths[str(path.resolve())]
        if not path.is_file():
            return None
        member = self.member("processing_input", path.name, "input:" + str(path.resolve()))
        evidence = self.bytes_evidence(member, path.read_bytes(), "derived_evidence" if path.suffix in {".csv", ".json"} else "decoded_bytes")
        self.paths[str(path.resolve())] = evidence["evidenceId"]
        return evidence["evidenceId"]

    def event(self, stage, processor, status, *, attempt_id=None, inputs=None, reason=None,
              error=None, output_count=None, outputs=None, scope=None):
        if status not in STATUSES:
            raise ValueError("invalid_processing_status")
        attempt_id = attempt_id or uuid.uuid4().hex
        diagnostic_ids = []
        if error is not None:
            diagnostic_id = uuid.uuid4().hex
            self.append("diagnostics", {"diagnosticId": diagnostic_id, "attemptId": attempt_id,
                        "reasonCode": reason or status, "exceptionType": type(error).__name__, "message": str(error)})
            diagnostic_ids.append(diagnostic_id)
        if status in {"read_failed", "unsupported", "parse_failed"}:
            evidence_inputs = set(inputs or [])
            for member in self.members:
                if evidence_inputs.intersection(member.get("evidenceIds", [])):
                    member["diagnosticIds"].extend(diagnostic_ids)
                    member["reasonCode"] = reason or status
        row = {"attemptId": attempt_id, "runId": self.run_id, "stage": stage, "processorId": processor,
               "parserIdentity": self.identity, "status": status, "reasonCode": reason or status,
               "reason": str(error) if error else reason or status, "diagnosticIds": diagnostic_ids,
               "inputEvidenceIds": inputs if inputs is not None else [getattr(self, "root_evidence", None)],
               "outputCount": output_count, "outputRefs": outputs or [],
               "observationScope": scope or "registered_call_only", "recordedAt": stamp()}
        row["inputEvidenceIds"] = [v for v in row["inputEvidenceIds"] if v]
        self.append("processing_results", row)
        if status == "started":
            self.pending[attempt_id] = row
        else:
            self.pending.pop(attempt_id, None)
        return attempt_id

    def call(self, processor, function, *args, stage="parse", input_path=None, input_ids=None, **kwargs):
        evidence_id = self.path_input(input_path) if input_path else self.root_evidence
        inputs = input_ids if input_ids is not None else ([evidence_id] if evidence_id else [])
        attempt = self.event(stage, processor, "started", inputs=inputs)
        try:
            value = function(*args, **kwargs)
        except LedgerWriteError:
            raise
        except BaseException as exc:
            self.event(stage, processor, "read_failed" if isinstance(exc, OSError) else "parse_failed",
                       attempt_id=attempt, inputs=inputs, error=exc)
            raise
        self.event(stage, processor, "success", attempt_id=attempt, inputs=inputs,
                   output_count=len(value) if isinstance(value, (list, dict, bytes)) else None)
        return value

    def finish(self, status="completed", published=False):
        for attempt, row in list(self.pending.items()):
            self.event(row["stage"], row["processorId"], "interrupted", attempt_id=attempt,
                       inputs=row["inputEvidenceIds"], reason="no_terminal_result")
        self.manifest.update(status=status, finishedAt=stamp(), published=published)
        self.save()
        validation = validate_run(self.map_directory, self.run)
        atomic_json(self.run / "validation.json", validation)
        self.manifest["ledgerIntegrity"] = "valid" if validation["valid"] else "invalid"
        self.manifest["files"] = [{"path": p.relative_to(self.run).as_posix(), "size": p.stat().st_size,
                                    "sha256": file_hash(p)} for p in sorted(self.run.rglob("*"))
                                   if p.is_file() and p.name != "manifest.json"]
        self.save()
        pointer = self.root / "manifest.json"
        old = json.loads(storage.read_text(pointer)) if storage.is_file(pointer) else {}
        old.update(schemaVersion=1, builderVersion=BUILDER_VERSION, latestRunId=self.run_id)
        if status == "completed" and self.manifest["mode"] in {"parse", "source_only"} and validation["valid"]:
            old["coverageRunId"] = self.run_id
        if published and validation["valid"]:
            old["currentRunId"] = self.run_id
            old["sourceSha256"] = self.manifest["sourceSha256"]
        atomic_json(pointer, old)
        if not validation["valid"]:
            raise ValueError("coverage_ledger_invalid: " + str(validation["issues"]))
        return validation


def validate_run(map_directory, run):
    issues = []
    run = Path(run)
    evidence, errors = read_jsonl(run / "evidence.jsonl")
    issues.extend(errors)
    results, errors = read_jsonl(run / "processing_results.jsonl")
    issues.extend(errors)
    if storage.is_file(run / "recovery.json"):
        results.extend(json.loads(storage.read_text(run / "recovery.json"))["results"])
    diagnostics, errors = read_jsonl(run / "diagnostics.jsonl")
    issues.extend(errors)
    ids = {row["evidenceId"] for row in evidence}
    diagnostic_ids = {row["diagnosticId"] for row in diagnostics}
    for row in evidence:
        try:
            ref = row["rawBytesRef"]
            path = evidence_path(map_directory, ref["path"], row.get("snapshotId"))
            with storage.open_binary(path) as stream:
                size = stream.seek(0, 2)
                if not 0 <= ref["start"] <= ref["end"] <= size:
                    raise ValueError("byte_reference_out_of_bounds")
                stream.seek(ref["start"])
                if sha(stream.read(ref["end"] - ref["start"])) != row["rawHash"]:
                    raise ValueError("evidence_hash_mismatch")
        except (OSError, ValueError, KeyError) as exc:
            issues.append(str(exc))
    terminal = {row["attemptId"] for row in results if row["status"] != "started"}
    for row in results:
        if row["status"] not in STATUSES:
            issues.append("invalid_processing_status")
        if row["status"] == "started" and row["attemptId"] not in terminal:
            issues.append("unterminated_attempt:" + row["attemptId"])
        if not set(row["inputEvidenceIds"]).issubset(ids):
            issues.append("dangling_input_evidence")
        if not set(row["diagnosticIds"]).issubset(diagnostic_ids):
            issues.append("dangling_diagnostic")
    inventory = json.loads(storage.read_text((run / "source_inventory.json")))
    if not any(m["sourceKind"] == "map_root" for m in inventory["members"]):
        issues.append("root_source_missing")
    for member in inventory["members"]:
        if not set(member.get("evidenceIds", [])).issubset(ids):
            issues.append("dangling_member_evidence")
        if member["readStatus"] not in {"not_attempted", "read_ok", "read_ok_empty", "read_failed", "unsupported"}:
            issues.append("invalid_member_read_status")
        if member["readStatus"] in {"read_ok", "read_ok_empty"} and not member.get("evidenceIds"):
            issues.append("member_evidence_missing")
    return {"valid": not issues, "issues": issues, "evidenceCount": len(evidence),
            "processingRecordCount": len(results), "memberCount": len(inventory["members"])}


@contextlib.contextmanager
def active(ledger):
    token = CURRENT.set(ledger)
    try:
        yield ledger
    finally:
        CURRENT.reset(token)


def observed(processor, function, *args, input_path=None, stage="parse", **kwargs):
    ledger = CURRENT.get()
    return ledger.call(processor, function, *args, input_path=input_path, stage=stage, **kwargs) if ledger else function(*args, **kwargs)


def diagnostic(processor, status, path=None, error=None, reason=None):
    ledger = CURRENT.get()
    if ledger:
        evidence_id = ledger.path_input(path) if path else ledger.root_evidence
        ledger.event("parse", processor, status, inputs=[evidence_id] if evidence_id else [], error=error, reason=reason)


def recover_interrupted(map_directory):
    root = Path(map_directory) / "artifacts" / "coverage" / "runs"
    for run in root.glob("*"):
        manifest_path = run / "manifest.json"
        if not storage.is_file(manifest_path):
            continue
        manifest = json.loads(storage.read_text(manifest_path))
        if manifest.get("status") != "running":
            continue
        if manifest.get("mode") == "process" and pid_alive(manifest.get("ownerPid")):
            continue
        rows, errors = read_jsonl(run / "processing_results.jsonl")
        terminal = {row["attemptId"] for row in rows if row["status"] != "started"}
        # Never rewrite a damaged journal. Recovery gets its own file.
        recovered = [{**row, "status": "interrupted", "reasonCode": "recovered_unterminated_attempt"}
                     for row in rows if row["status"] == "started" and row["attemptId"] not in terminal]
        atomic_json(run / "recovery.json", {"results": recovered, "journalErrors": errors})
        manifest.update(status="interrupted", finishedAt=stamp())
        atomic_json(manifest_path, manifest)


def pid_alive(pid):
    if not isinstance(pid, int) or pid <= 0:
        return False
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.OpenProcess.restype = wintypes.HANDLE
        handle = kernel.OpenProcess(0x1000, False, pid)
        if not handle:
            return False
        code = wintypes.DWORD()
        try:
            return bool(kernel.GetExitCodeProcess(handle, ctypes.byref(code))) and code.value == 259
        finally:
            kernel.CloseHandle(handle)
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def coverage_available(map_directory, source_sha):
    root = Path(map_directory) / "artifacts" / "coverage"
    try:
        pointer = json.loads(storage.read_text((root / "manifest.json")))
        run = safe_path(root / "runs", pointer["coverageRunId"])
        manifest = json.loads(storage.read_text((run / "manifest.json")))
        if manifest["sourceSha256"] != source_sha or manifest["status"] != "completed" or manifest["builderVersion"] != BUILDER_VERSION:
            return False
        for entry in manifest["files"]:
            if file_hash(safe_path(run, entry["path"])) != entry["sha256"]:
                return False
        return validate_run(map_directory, run)["valid"]
    except (OSError, ValueError, KeyError):
        return False
