from __future__ import annotations

import argparse
import hashlib
import io
import json
import sys
from pathlib import Path

from PIL import Image


PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from tools.analyze_w3x import MpqArchive  # noqa: E402


PET_NAMES = {
    "n037": "浣熊", "n038": "海龟", "n05P": "小牛", "n03G": "小猪",
    "n03A": "小狼", "n039": "小鬼", "n03E": "企鹅", "n03J": "鹰",
    "n05A": "绵羊", "n05B": "小鱼人", "n06G": "马", "n085": "青蛙",
    "n086": "飞翔的绵羊", "n08F": "小火箭",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="从地图和魔兽资源提取宠物头像。")
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--warcraft-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    return parser.parse_args()


def parse_unit_strings(path: Path) -> dict[str, dict[str, str]]:
    sections: dict[str, dict[str, str]] = {}
    current: dict[str, str] | None = None
    for raw_line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        line = raw_line.strip()
        if line.startswith("[") and line.endswith("]"):
            current = sections.setdefault(line[1:-1], {})
        elif current is not None and "=" in line:
            key, value = line.split("=", 1)
            current[key.strip()] = value.strip().strip('"')
    return sections


def archives(artifacts: Path, warcraft_dir: Path) -> list[Path]:
    source_dir = artifacts.parent / "source"
    candidates = [
        *sorted(source_dir.glob("*.w3x")),
        warcraft_dir / "patch.mpq",
        warcraft_dir / "War3Patch.mpq",
        warcraft_dir / "War3xLocal.mpq",
        warcraft_dir / "War3x.mpq",
        warcraft_dir / "war3.mpq",
    ]
    return [path for path in candidates if path.is_file()]


def main() -> int:
    args = parse_args()
    artifacts = args.artifacts.resolve()
    strings = parse_unit_strings(artifacts / "raw" / "Units__CampaignUnitStrings.txt")
    records = [
        {"unitId": unit_id, "name": name, "art": strings.get(unit_id, {}).get("Art", "")}
        for unit_id, name in PET_NAMES.items()
    ]
    unresolved = {record["art"] for record in records if record["art"]}
    resolved: dict[str, tuple[bytes, str]] = {}
    archive_paths = archives(artifacts, args.warcraft_dir.resolve())
    for archive_path in archive_paths:
        archive = MpqArchive(archive_path)
        for icon_path in list(unresolved):
            payload = archive.read_file(icon_path)
            if payload is not None:
                resolved[icon_path] = (payload, archive_path.name)
                unresolved.remove(icon_path)
        del archive

    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    for record in records:
        source = resolved.get(record["art"])
        record["status"] = "missing"
        record["sourceArchive"] = None
        record["sha256"] = None
        if source:
            payload, archive_name = source
            target = output / f"{record['unitId']}.png"
            with Image.open(io.BytesIO(payload)) as image:
                image.convert("RGBA").save(target, format="PNG", optimize=True)
            record["status"] = "ready"
            record["sourceArchive"] = archive_name
            record["sha256"] = hashlib.sha256(target.read_bytes()).hexdigest()

    manifest = {
        "schemaVersion": 1,
        "petCount": len(records),
        "readyCount": sum(record["status"] == "ready" for record in records),
        "missingCount": sum(record["status"] == "missing" for record in records),
        "records": records,
    }
    (output / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({key: manifest[key] for key in ("petCount", "readyCount", "missingCount")}, ensure_ascii=False))
    return 0 if manifest["missingCount"] == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
