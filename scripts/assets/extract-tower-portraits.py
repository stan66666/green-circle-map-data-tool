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


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="从地图单位头像字段提取英雄塔和成长塔头像。")
    parser.add_argument("--artifacts", type=Path, required=True, help="已解析地图的 artifacts 目录")
    parser.add_argument("--warcraft-dir", type=Path, required=True, help="魔兽争霸 III 安装目录")
    parser.add_argument("--output", type=Path, required=True, help="PNG 头像输出目录")
    return parser.parse_args()


def parse_unit_strings(path: Path) -> dict[str, dict[str, str]]:
    sections: dict[str, dict[str, str]] = {}
    current: dict[str, str] | None = None
    for raw_line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        line = raw_line.strip()
        if line.startswith("[") and line.endswith("]"):
            current = sections.setdefault(line[1:-1], {})
            continue
        if current is None or "=" not in line:
            continue
        key, value = line.split("=", 1)
        current[key.strip()] = value.strip().strip('"')
    return sections


def load_towers(index_path: Path) -> list[dict[str, str]]:
    data = json.loads(index_path.read_text(encoding="utf-8"))
    towers: list[dict[str, str]] = []
    for category in ("growth_towers", "hero_towers"):
        category_name = "growth" if category == "growth_towers" else "hero"
        for record in data.get(category, []):
            towers.append(
                {
                    "category": category_name,
                    "towerId": str(record["tower_id"]),
                    "towerName": str(record["tower_name"]),
                }
            )
    return towers


def archive_candidates(artifacts: Path, warcraft_dir: Path) -> list[Path]:
    source_dir = artifacts.parent / "source"
    map_sources = sorted(source_dir.glob("*.w3x")) if source_dir.is_dir() else []
    game_archives = [
        warcraft_dir / "patch.mpq",
        warcraft_dir / "War3Patch.mpq",
        warcraft_dir / "War3xLocal.mpq",
        warcraft_dir / "War3x.mpq",
        warcraft_dir / "war3.mpq",
    ]
    return [path for path in [*map_sources, *game_archives] if path.is_file()]


def read_icons(icon_paths: set[str], archives: list[Path]) -> dict[str, tuple[bytes, Path]]:
    unresolved = set(icon_paths)
    resolved: dict[str, tuple[bytes, Path]] = {}
    for archive_path in archives:
        if not unresolved:
            break
        archive = MpqArchive(archive_path)
        for icon_path in list(unresolved):
            payload = archive.read_file(icon_path)
            if payload is None:
                continue
            resolved[icon_path] = (payload, archive_path)
            unresolved.remove(icon_path)
        del archive
    return resolved


def save_png(payload: bytes, target: Path) -> None:
    with Image.open(io.BytesIO(payload)) as image:
        rgba = image.convert("RGBA")
        rgba.save(target, format="PNG", optimize=True)


def portable_path(path: Path) -> str:
    try:
        return path.relative_to(PROJECT_ROOT).as_posix()
    except ValueError:
        return path.name


def main() -> int:
    args = parse_args()
    artifacts = args.artifacts.resolve()
    index_path = artifacts / "tower_database" / "index.json"
    strings_path = artifacts / "raw" / "Units__CampaignUnitStrings.txt"
    if not index_path.is_file() or not strings_path.is_file():
        raise FileNotFoundError("artifacts 中缺少塔目录或单位字符串文件。")

    towers = load_towers(index_path)
    unit_strings = parse_unit_strings(strings_path)
    for tower in towers:
        tower["art"] = unit_strings.get(tower["towerId"], {}).get("Art", "")

    icon_paths = {tower["art"] for tower in towers if tower["art"]}
    archives = archive_candidates(artifacts, args.warcraft_dir.resolve())
    resolved = read_icons(icon_paths, archives)

    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    manifest_records: list[dict[str, object]] = []
    for tower in towers:
        icon_path = tower["art"]
        payload_source = resolved.get(icon_path)
        status = "missing"
        source_archive = None
        sha256 = None
        if payload_source is not None:
            payload, source = payload_source
            target = output / f"{tower['towerId']}.png"
            save_png(payload, target)
            status = "ready"
            source_archive = source.name
            sha256 = hashlib.sha256(target.read_bytes()).hexdigest()
        manifest_records.append(
            {
                **tower,
                "status": status,
                "sourceArchive": source_archive,
                "sha256": sha256,
            }
        )

    manifest = {
        "schemaVersion": 1,
        "sourceIndex": portable_path(index_path),
        "sourceUnitStrings": portable_path(strings_path),
        "archives": [path.name for path in archives],
        "towerCount": len(towers),
        "readyCount": sum(record["status"] == "ready" for record in manifest_records),
        "missingCount": sum(record["status"] == "missing" for record in manifest_records),
        "records": manifest_records,
    }
    (output / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({key: manifest[key] for key in ("towerCount", "readyCount", "missingCount")}, ensure_ascii=False))
    return 0 if manifest["missingCount"] == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
