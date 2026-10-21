"""Explicit, original-byte-checked historical inputs for local data tests.

GREEN_CIRCLE_EXACT_TEST_INPUTS names a small JSON manifest with a ``versions``
object. Each required version has ``originalPath`` and ``rawDirectory``. Nothing
falls back to the user's database or an automatically selected newer map.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "tools") not in sys.path:
    sys.path.insert(0, str(ROOT / "tools"))

from analyze_w3x import MpqArchive


EXPECTED_ORIGINALS = {
    "V8.7.9": "ce8d92aea94584c31393f936c0b14b383ebc1db1a5934b9358dd9ea4f74b38f0",
    "V8.8.1": "395b05084d9abf70ecdf5acc3a5fe8fd6a4c2b97fb074efa28afb6326859541c",
    "V9.0.3": "a08f17b630867d635ed382401246c9640b7fffa8dc43d107777096cfbcf26182",
    "V9.0.4": "79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf",
}
ENVIRONMENT = "GREEN_CIRCLE_EXACT_TEST_INPUTS"


def _reject_user_map_path(path: Path) -> Path:
    """Reject lexical paths and symlink/junction aliases into user map storage."""
    formal = ROOT / "app_data" / "maps"
    lexical = path.absolute()
    if lexical.is_relative_to(formal.absolute()):
        raise AssertionError("Historical tests must not read app_data/maps")
    resolved = path.resolve(strict=True)
    if resolved.is_relative_to(formal.resolve(strict=False)):
        raise AssertionError("Historical test input aliases app_data/maps")
    return resolved


def exact_raw(version: str, members: tuple[str, ...]) -> Path:
    if version not in EXPECTED_ORIGINALS:
        raise AssertionError(f"Unregistered exact test version: {version}")
    value = os.environ.get(ENVIRONMENT)
    if not value:
        raise AssertionError(f"Set {ENVIRONMENT} to explicit exact historical inputs; no user-library fallback")
    manifest_path = _reject_user_map_path(Path(value))
    if not manifest_path.is_file() or manifest_path.stat().st_size > 65536:
        raise AssertionError("Exact test input manifest is absent or too large")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    versions = manifest.get("versions") if isinstance(manifest, dict) else None
    entry = versions.get(version) if isinstance(versions, dict) else None
    if not isinstance(entry, dict):
        raise AssertionError(f"Exact historical input missing for {version}")
    if not all(isinstance(entry.get(key), str) and entry[key].strip()
               for key in ("originalPath", "rawDirectory")):
        raise AssertionError(f"Invalid originalPath/rawDirectory for {version}")
    original = _reject_user_map_path(Path(entry["originalPath"]))
    raw = _reject_user_map_path(Path(entry["rawDirectory"]))
    if not original.is_file() or not raw.is_dir():
        raise AssertionError(f"Original map/raw directory missing for {version}")
    archive = MpqArchive(original)
    if hashlib.sha256(archive.data).hexdigest() != EXPECTED_ORIGINALS[version]:
        raise AssertionError(f"Exact original identity mismatch for {version}")
    for member in members:
        if not member or Path(member).name != member or member in {".", ".."}:
            raise AssertionError(f"Invalid exact test member: {member}")
        raw_path = _reject_user_map_path(raw / member)
        if not raw_path.is_relative_to(raw) or not raw_path.is_file():
            raise AssertionError(f"Historical member escapes its raw directory: {member}")
        original_bytes = archive.read_file(member.replace("__", "\\"))
        if original_bytes is None or raw_path.read_bytes() != original_bytes:
            raise AssertionError(f"Original member bytes mismatch for {version}: {member}")
    return raw
