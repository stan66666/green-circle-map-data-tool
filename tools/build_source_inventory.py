"""Enumerate MPQ storage without requiring filenames or interpreting gameplay."""
from pathlib import Path
from coverage_ledger import observed, LedgerWriteError

MAX_MEMBER_BYTES = 256 * 1024 * 1024


def build_source_inventory(ledger, analyzer=None):
    if analyzer is None:
        import analyze_w3x as analyzer
    try:
        archive = observed("mpq_open", analyzer.MpqArchive, ledger.source, stage="discover")
    except LedgerWriteError:
        raise
    except (ValueError, OSError, NotImplementedError):
        ledger.members[0]["discoveryStatus"] = "unavailable"
        ledger.save()
        return None
    names = list(analyzer.KNOWN_FILES)
    try:
        data = observed("listfile_probe", archive.read_file, "(listfile)", stage="read")
        if data is not None:
            names.extend(analyzer.decode_text(data).splitlines())
        else:
            ledger.event("discover", "listfile_probe", "not_attempted", reason="listfile_absent")
    except LedgerWriteError:
        raise
    except (ValueError, OSError, NotImplementedError) as exc:
        ledger.event("read", "listfile_probe", "read_failed", error=exc)
    name_hashes = {}
    for name in names:
        name = name.strip()
        if name:
            name_hashes.setdefault((analyzer.mpq_hash(name, analyzer.HASH_NAME_A),
                                    analyzer.mpq_hash(name, analyzer.HASH_NAME_B)), []).append(name)
    used, intervals = set(), []
    for index, entry in enumerate(archive.hash_table):
        if entry.block_index in (0xFFFFFFFF, 0xFFFFFFFE):
            continue
        block_index = entry.block_index
        matches = list(dict.fromkeys(name_hashes.get((entry.name_a, entry.name_b), [])))
        name = matches[0] if len(matches) == 1 else None
        member = ledger.member("archive_member", name, {"hashIndex": index, "nameHashA": entry.name_a,
                  "nameHashB": entry.name_b, "blockIndex": block_index, "locale": entry.locale, "platform": entry.platform})
        used.add(block_index)
        if block_index >= len(archive.block_table):
            member["readStatus"] = "read_failed"
            ledger.event("read", "mpq_member", "read_failed", reason="invalid_block_index")
            continue
        block = archive.block_table[block_index]
        start, end = archive.base_offset + block.offset, archive.base_offset + block.offset + block.compressed_size
        member["blockMetadata"] = vars(block).copy()
        try:
            archive.validate_member(block)
            stored = ledger.add_reference(member, ledger.source, start, end, "stored_bytes")
            member["hash"]["stored"] = stored["rawHash"]
            intervals.append((start, end))
            if not block.flags & analyzer.MPQ_FILE_EXISTS:
                raise ValueError("member_block_not_present")
            if block.file_size > MAX_MEMBER_BYTES:
                raise NotImplementedError("member_size_resource_limit")
            empty = block.file_size == 0 and block.compressed_size == 0
            if not empty and name is None and block.flags & analyzer.MPQ_FILE_ENCRYPTED:
                raise NotImplementedError("encrypted_member_name_unknown")
            data = ledger.call("mpq_member", archive._decode_file_blob, name or "", block,
                               archive.data[start:end], stage="read", input_ids=[stored["evidenceId"]])
            if len(data) != block.file_size:
                raise ValueError("member_decoded_size_mismatch")
            evidence = ledger.bytes_evidence(member, data)
            member["readStatus"] = "read_ok_empty" if empty else "read_ok"
            member["sourcePresent"] = True
            member["parseApplicability"] = "empty" if empty else "unclassified"
            member["reasonCode"] = "legal_empty_member" if empty else "decoded_member"
            member["hash"]["decoded"] = evidence["rawHash"]
            ledger.event("parse", "member_parser_dispatch", "not_attempted", inputs=[evidence["evidenceId"]],
                         reason="empty_member_not_applicable" if empty else "no_registered_member_parser_yet", scope="member_bytes")
            if name:
                ledger.named_evidence[name.replace("\\", "/").lower()] = evidence["evidenceId"]
        except LedgerWriteError:
            raise
        except NotImplementedError as exc:
            member["readStatus"] = "unsupported"
            ledger.event("read", "mpq_member", "unsupported", error=exc, inputs=member.get("evidenceIds", []))
        except Exception as exc:
            member["readStatus"] = "read_failed"
            ledger.event("read", "mpq_member", "read_failed", error=exc, inputs=member.get("evidenceIds", []))
        ledger.save()
    # All remaining bytes are retained as storage regions, including tables, header,
    # orphan blocks and padding. No claim that they are game mechanisms.
    cursor = 0
    for start, end in sorted(intervals):
        if start > cursor:
            region = ledger.member("unclassified_region", None, {"byteStart": cursor, "byteEnd": start})
            evidence = ledger.add_reference(region, ledger.source, cursor, start, "stored_bytes")
            region.update(readStatus="read_ok", hash={"stored": evidence["rawHash"]})
        cursor = max(cursor, end)
    if cursor < len(archive.data):
        region = ledger.member("unclassified_region", None, {"byteStart": cursor, "byteEnd": len(archive.data)})
        evidence = ledger.add_reference(region, ledger.source, cursor, len(archive.data), "stored_bytes")
        region.update(readStatus="read_ok", hash={"stored": evidence["rawHash"]})
    ledger.save()
    return archive
