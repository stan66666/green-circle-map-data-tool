from __future__ import annotations

import hashlib
import json
import re
import struct
from pathlib import Path
from typing import Any


SCHEMA_VERSION = 1
SOURCE_FILE = "war3map.w3i"
SOURCE_FIELD = "loadingScreenText"
_COLOR_CODE = re.compile(r"\|c[0-9a-fA-F]{8}|\|r", re.IGNORECASE)
_HEADING = re.compile(r"[【\[]\s*(更新简介|更新公告|更新内容)\s*[】\]]")
_NUMBERED_ENTRY = re.compile(r"^\s*(\d+)\s*[.．、)]\s*(.*?)\s*$")


class _W3IReader:
    def __init__(self, payload: bytes) -> None:
        self.payload = payload
        self.offset = 0

    def _take(self, length: int) -> bytes:
        end = self.offset + length
        if length < 0 or end > len(self.payload):
            raise ValueError("war3map.w3i 文件被截断或结构无效")
        value = self.payload[self.offset : end]
        self.offset = end
        return value

    def read_i32(self) -> int:
        return struct.unpack("<i", self._take(4))[0]

    def read_u32(self) -> int:
        return struct.unpack("<I", self._take(4))[0]

    def read_byte(self) -> int:
        return self._take(1)[0]

    def read_c_string(self) -> str:
        end = self.payload.find(b"\x00", self.offset)
        if end < 0:
            raise ValueError("war3map.w3i 字符串字段没有结束标记")
        raw = self.payload[self.offset : end]
        self.offset = end + 1
        for encoding in ("utf-8", "gb18030"):
            try:
                return raw.decode(encoding)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", errors="replace")

    def skip(self, length: int) -> None:
        self._take(length)


def _read_loading_screen_text(payload: bytes) -> tuple[int, str]:
    """按 Warcraft III 地图信息结构读取正式 loadingScreenText 字段。"""

    reader = _W3IReader(payload)
    format_version = reader.read_i32()
    reader.read_i32()  # save count
    reader.read_i32()  # editor version

    for _ in range(4):
        reader.read_c_string()
    reader.skip(8 * 4)  # camera bounds
    reader.skip(4 * 4)  # camera bound complements
    reader.read_i32()  # playable width
    reader.read_i32()  # playable height
    reader.read_u32()  # map flags
    reader.read_byte()  # main tileset
    reader.read_i32()  # loading screen background
    reader.read_c_string()  # loading screen model path
    loading_screen_text = reader.read_c_string()
    return format_version, loading_screen_text


def _clean_text(value: str) -> str:
    value = _COLOR_CODE.sub("", value)
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in value.split("\n")]
    return "\n".join(lines).strip()


def _parse_entries(announcement_text: str) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    blank_after_entry = False
    for line in announcement_text.split("\n"):
        line = line.strip()
        if not line:
            if entries:
                blank_after_entry = True
            continue
        match = _NUMBERED_ENTRY.match(line)
        if match:
            text = match.group(2).strip()
            if text:
                entries.append({"index": int(match.group(1)), "text": text})
                blank_after_entry = False
            continue
        if blank_after_entry:
            break
        if entries:
            entries[-1]["text"] = f"{entries[-1]['text']} {line}".strip()
    return entries


def extract_document(payload: bytes, map_sha256: str) -> dict[str, Any]:
    format_version, loading_text = _read_loading_screen_text(payload)
    cleaned = _clean_text(loading_text)
    heading = _HEADING.search(cleaned)
    if heading is None:
        title = None
        raw_text = cleaned
        entries: list[dict[str, Any]] = []
        notice_found = False
    else:
        title = heading.group(1)
        raw_text = cleaned[heading.start() :].strip()
        entries = _parse_entries(cleaned[heading.end() :].strip())
        notice_found = True

    return {
        "schemaVersion": SCHEMA_VERSION,
        "mapSha256": map_sha256,
        "sourceFile": SOURCE_FILE,
        "sourceField": SOURCE_FIELD,
        "sourceFileSha256": hashlib.sha256(payload).hexdigest(),
        "w3iFormatVersion": format_version,
        "noticeFound": notice_found,
        "title": title,
        "rawText": raw_text,
        "entries": entries,
    }


def extract_update_announcement(
    raw_directory: Path, map_sha256: str, output_path: Path
) -> dict[str, Any]:
    source_path = Path(raw_directory) / SOURCE_FILE
    if not source_path.is_file():
        raise FileNotFoundError(f"地图解包结果缺少 {SOURCE_FILE}")
    document = extract_document(source_path.read_bytes(), map_sha256)
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(document, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return {
        "noticeFound": document["noticeFound"],
        "entryCount": len(document["entries"]),
        "sourceFile": SOURCE_FILE,
        "sourceField": SOURCE_FIELD,
        "outputFile": str(output_path),
    }
