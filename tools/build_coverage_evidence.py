"""Persist byte-preserving source evidence and label legacy projections as derived."""
import shutil
from pathlib import Path
from coverage_ledger import atomic_json, sha


def persist_text(ledger):
    text_extensions = {".j", ".txt", ".slk", ".lua", ".ini", ".fdf", ".toc"}
    for member in ledger.members:
        name = member.get("sourceName") or ""
        if Path(name).suffix.lower() not in text_extensions or member["readStatus"] not in {"read_ok", "read_ok_empty"}:
            continue
        decoded = next((ledger.evidence[eid] for eid in member.get("evidenceIds", [])
                        if ledger.evidence[eid]["evidenceKind"] == "decoded_bytes"), None)
        if not decoded:
            continue
        ref = decoded["rawBytesRef"]
        raw = (ledger.map_directory / ref["path"]).read_bytes()[ref["start"]:ref["end"]]
        encoding = "utf-8"
        try:
            text = raw.decode(encoding)
        except UnicodeDecodeError:
            encoding = "latin1"
            text = raw.decode(encoding)
        path = ledger.run / "text" / (decoded["rawHash"] + ".txt")
        path.write_bytes(text.encode("utf-8"))
        evidence = ledger.add_reference(member, path, 0, path.stat().st_size, "decoded_text", "success")
        ledger.event("decode", "text_representation", "success", inputs=[decoded["evidenceId"]],
                     outputs=[{"evidenceId": evidence["evidenceId"], "encoding": encoding,
                               "decodeStatus": "exact_utf8" if encoding == "utf-8" else "byte_preserving_fallback"}],
                     output_count=1, scope="member_text_representation")
    ledger.save()


def archive_legacy_evidence(ledger, version_dir):
    source = Path(version_dir) / "tower_database" / "evidence"
    if not source.is_dir():
        ledger.event("build", "legacy_evidence_archive", "outcome_unobserved", reason="legacy_evidence_unavailable")
        return
    destination = ledger.run / "legacy_evidence"
    paths = [path for path in sorted(source.rglob("*")) if path.is_file()]
    # Declare the complete derived source list before copying. Persisting it once
    # avoids quadratic metadata writes while preserving interrupted-run discovery.
    members = {path: ledger.member("derived_artifact", path.name,
               "legacy:" + path.relative_to(source).as_posix(), persist=False) for path in paths}
    ledger.save()
    for path in paths:
        target = destination / path.relative_to(source)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
        member = members[path]
        evidence = ledger.add_reference(member, target, 0, target.stat().st_size, "derived_evidence", "success")
        member.update(readStatus="read_ok", hash={"derived": evidence["rawHash"]})
    ledger.save()
    ledger.event("build", "legacy_evidence_archive", "success", output_count=len(paths))


def ensure_coverage(map_directory, source, source_sha, parser_identity=None):
    from coverage_ledger import CoverageLedger, active, coverage_available, recover_interrupted
    from build_source_inventory import build_source_inventory
    if coverage_available(map_directory, source_sha):
        from build_coverage_facts import build_coverage_facts
        build_coverage_facts(map_directory)
        return False
    recover_interrupted(map_directory)
    ledger = CoverageLedger(map_directory, source, source_sha, parser_identity, mode="source_only")
    try:
        with active(ledger):
            ledger.event("build", "historical_processing", "outcome_unobserved", reason="legacy_missing")
            archive = ledger.call("source_inventory", build_source_inventory, ledger, stage="discover")
            ledger.call("persistent_text", persist_text, ledger, stage="decode")
        ledger.finish("completed" if archive else "failed")
        from build_coverage_facts import build_coverage_facts
        build_coverage_facts(map_directory)
    except BaseException as exc:
        if ledger.manifest["status"] == "running":
            ledger.event("build", "coverage_only", "read_failed" if isinstance(exc, OSError) else "parse_failed", error=exc)
            ledger.finish("failed")
        raise
    return True
