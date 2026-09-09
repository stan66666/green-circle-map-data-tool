from __future__ import annotations

import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

from blp_texture import decode_texture

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from tools.analyze_w3x import (
    HASH_FILE_KEY, MPQ_FILE_COMPRESS, MPQ_FILE_ENCRYPTED, MPQ_FILE_FIX_KEY,
    MPQ_FILE_SECTOR_CRC, MPQ_FILE_SINGLE_UNIT, MpqArchive,
    decrypt_table, decompress_mpq_chunk, mpq_hash, parse_slk, u32,
)


class AssetArchive(MpqArchive):
    def _decode_file_blob(self, name, block, blob):
        if not (block.flags & MPQ_FILE_ENCRYPTED and block.flags & MPQ_FILE_COMPRESS) or block.flags & MPQ_FILE_SINGLE_UNIT:
            return super()._decode_file_blob(name, block, blob)
        # StormLib's encrypted-sector contract: table key - 1, sector key + index.
        key = mpq_hash(Path(name.replace('\\', '/')).name, HASH_FILE_KEY)
        if block.flags & MPQ_FILE_FIX_KEY:
            key = u32((key + block.offset) ^ block.file_size)
        sectors = math.ceil(block.file_size / self.sector_size)
        count = sectors + 1 + bool(block.flags & MPQ_FILE_SECTOR_CRC)
        offsets = struct.unpack(f'<{count}I', decrypt_table(blob[:count * 4], u32(key - 1)))
        if offsets[0] < count * 4 or offsets[sectors] > len(blob) or list(offsets[:sectors + 1]) != sorted(offsets[:sectors + 1]):
            raise ValueError(f'Invalid encrypted sector table: {name}')
        result = bytearray()
        for index in range(sectors):
            sector = decrypt_table(blob[offsets[index]:offsets[index + 1]], u32(key + index))
            expected = min(self.sector_size, block.file_size - len(result))
            decoded = decompress_mpq_chunk(sector, expected, block.flags)
            if len(decoded) != expected:
                raise ValueError(f'Unexpected decoded sector length: {name}/{index}')
            result.extend(decoded)
        return bytes(result)


def parse_unit_strings(path: Path) -> dict[str, dict[str, str]]:
    sections: dict[str, dict[str, str]] = {}
    current: dict[str, str] | None = None
    for raw_line in path.read_text(encoding='utf-8-sig', errors='replace').splitlines():
        line = raw_line.strip()
        if line.startswith('[') and line.endswith(']'):
            current = sections.setdefault(line[1:-1], {})
        elif current is not None and '=' in line:
            key, value = line.split('=', 1)
            current[key.strip()] = value.strip().strip('"')
    return sections


def read_first(paths: list[Path], internal: str) -> tuple[bytes, str]:
    for path in paths:
        if not path.is_file():
            continue
        archive = AssetArchive(path)
        try:
            payload = archive.read_file(internal)
        finally:
            del archive
        if payload is not None:
            return payload, path.name
    raise RuntimeError(f'Missing base-game metadata: {internal}')


def resolve_hero_models(work: Path, artifacts: Path, game_archives: list[Path], ui_rows: dict[str, dict[str, str]], tower_ids: list[str]) -> dict[str, dict[str, object]]:
    map_strings = parse_unit_strings(artifacts / 'raw/Units__CampaignUnitStrings.txt')
    ui_payload, ui_archive = read_first(game_archives, r'Units\UnitUI.slk')
    base_ui_path = work / 'base-game-unit-ui.slk'
    base_ui_path.write_bytes(ui_payload)
    base_ui = parse_slk(base_ui_path)
    base_strings: dict[str, dict[str, str]] = {}
    art_ids: dict[str, set[str]] = {}
    string_sources: list[str] = []
    for name in ('Campaign', 'Human', 'Orc', 'Undead', 'NightElf', 'Neutral'):
        for suffix in ('UnitStrings', 'UnitFunc'):
            try:
                payload, archive_name = read_first(game_archives, fr'Units\{name}{suffix}.txt')
            except RuntimeError:
                continue
            path = work / f'base-game-{name.lower()}-{suffix.lower()}.txt'
            path.write_bytes(payload)
            for base_id, fields in parse_unit_strings(path).items():
                base_strings.setdefault(base_id, {}).update(fields)
                if fields.get('Art'):
                    art_ids.setdefault(fields['Art'].lower(), set()).add(base_id)
            string_sources.append(f'{archive_name}:Units/{name}{suffix}.txt')
    by_art: dict[str, list[tuple[str, dict[str, str], dict[str, str]]]] = {}
    for art, base_ids in art_ids.items():
        for base_id in base_ids:
            model = base_ui.get(base_id, {}).get('file', '')
            if model and model != '_':
                by_art.setdefault(art, []).append((base_id, base_ui[base_id], base_strings[base_id]))
    result: dict[str, dict[str, object]] = {}
    for tower_id in tower_ids:
        ui = ui_rows[tower_id]
        art = map_strings.get(tower_id, {}).get('Art', '')
        tower_name = map_strings.get(tower_id, {}).get('Name', '')
        candidates = by_art.get(art.lower(), [])
        sound = ui.get('unitSound', '')
        if not candidates:
            raise RuntimeError(f'No base model matches hero art for {tower_id}, name={tower_name!r}, art={art!r}')
        def rank(candidate: tuple[str, dict[str, str], dict[str, str]]) -> tuple[int, int, int, int, str]:
            base_id, base_fields, base_text = candidate
            base_name = base_text.get('Name', '')
            exact_name = bool(tower_name and tower_name == base_name)
            partial_name = bool(tower_name and (tower_name in base_name or base_name in tower_name))
            sound_match = bool(sound and base_fields.get('unitSound') == sound)
            canonical = base_fields.get('campaign') == '0' and base_fields.get('hiddenInEditor') == '0'
            return (-int(exact_name), -int(partial_name), -int(sound_match), -int(canonical), base_id.lower())
        ranked = sorted(candidates, key=rank)
        base_id, base_fields, base_text = ranked[0]
        unique_models = sorted({candidate[1]['file'].lower() for candidate in candidates})
        base_name = base_text.get('Name', '')
        if len(unique_models) == 1:
            confidence = 'unique-icon-model'
        elif tower_name and tower_name == base_name:
            confidence = 'exact-name-among-icon-matches'
        else:
            confidence = 'ranked-icon-inference'
        result[tower_id] = {
            'path': base_fields['file'].rsplit('.', 1)[0] + '.mdx',
            'evidence': {
                'method': 'map-icon-to-base-unit-model',
                'confidence': confidence,
                'mapArt': art,
                'mapTowerName': tower_name,
                'mapShellModel': ui.get('file'),
                'baseUnitId': base_id,
                'baseUnitName': base_text.get('Name'),
                'baseUnitSound': base_fields.get('unitSound'),
                'baseUnitUiSource': f'{ui_archive}:Units/UnitUI.slk',
                'baseUnitStringSources': string_sources,
                'matchingBaseUnitCount': len(candidates),
                'candidateModels': [
                    {'baseUnitId': candidate[0], 'baseUnitName': candidate[2].get('Name'), 'model': candidate[1].get('file')}
                    for candidate in ranked
                ],
            },
        }
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description='Prepare source-backed tower model card assets.')
    parser.add_argument('--map-directory', type=Path, required=True)
    parser.add_argument('--warcraft-directory', type=Path, required=True)
    parser.add_argument('--work-directory', type=Path, required=True)
    parser.add_argument('--category', choices=('growth', 'hero'), default='growth')
    parser.add_argument('--textures', action='store_true')
    args = parser.parse_args()
    work = args.work_directory.resolve()
    work.mkdir(parents=True, exist_ok=True)
    artifacts = args.map_directory / 'artifacts'
    sources = list((args.map_directory / 'source').glob('*.w3x'))
    if len(sources) != 1:
        raise ValueError('Expected one unambiguous source map.')
    game_archives = [args.warcraft_directory / name for name in ['patch.mpq', 'War3Patch.mpq', 'War3xLocal.mpq', 'War3x.mpq', 'war3.mpq']]
    archives = [sources[0], *game_archives]
    requests: dict[str, str] = {}
    if args.textures:
        manifest = json.loads((work / 'sources.json').read_text(encoding='utf8'))
        for record in manifest['records']:
            summary = json.loads((work / f"{record['towerId']}.json").read_text(encoding='utf8'))
            record['textures'] = []
            for texture in summary['textures']:
                internal = texture.get('Image')
                if not internal:
                    internal = {
                        1: r'ReplaceableTextures\TeamColor\TeamColor02.blp',
                        2: r'ReplaceableTextures\TeamGlow\TeamGlow02.blp',
                    }.get(texture.get('ReplaceableId'))
                if not internal:
                    raise ValueError(f"Unresolved replacement texture for {record['towerId']}: {texture}")
                output = f"textures/{hashlib.sha256(internal.lower().encode()).hexdigest()[:20]}.png"
                requests[internal.lower()] = output
                record['textures'].append({'path': internal, 'output': output})
    else:
        index = json.loads((artifacts / 'tower_database/index.json').read_text(encoding='utf8'))
        ui_path = artifacts / 'raw/Units__UnitUI.slk'
        ui_rows = parse_slk(ui_path)
        hero_ids = [str(tower['tower_id']) for tower in index['hero_towers']]
        hero_models = resolve_hero_models(work, artifacts, game_archives, ui_rows, hero_ids) if args.category == 'hero' else {}
        records = []
        category_key = f'{args.category}_towers'
        for ordinal, tower in enumerate(index[category_key], 1):
            tower_id = tower['tower_id']
            if len(tower_id) != 4 or not tower_id.isascii() or not tower_id.isalnum():
                raise ValueError(f'Unsafe tower identifier: {tower_id}')
            ui = ui_rows[tower_id]
            resolved_model = hero_models.get(tower_id)
            model = str(resolved_model['path']) if resolved_model else ui['file'].rsplit('.', 1)[0] + '.mdx'
            requests[model.lower()] = f'{tower_id}.mdx'
            evidence = resolved_model['evidence'] if resolved_model else {'method': 'direct-map-unit-ui', 'mapUnitUiSource': 'artifacts/raw/Units__UnitUI.slk'}
            records.append({'towerId': tower_id, 'towerName': tower['tower_name'], 'ordinal': ordinal, 'unitUi': ui, 'model': {'path': model, 'output': f'{tower_id}.mdx', 'evidence': evidence}})
        manifest = {'schemaVersion': 1, 'category': args.category, 'mapFile': sources[0].name, 'mapSha256': hashlib.sha256(sources[0].read_bytes()).hexdigest(), 'unitUiSha256': hashlib.sha256(ui_path.read_bytes()).hexdigest(), 'records': records}

    resolved = {}
    for archive_path in archives:
        if not requests:
            break
        if not archive_path.is_file():
            continue
        archive = AssetArchive(archive_path)
        for internal, output in list(requests.items()):
            try:
                blob = archive.read_file(internal)
            except Exception as error:
                raise RuntimeError(f'{archive_path.name}: {internal}: {error}') from error
            if blob is None:
                continue
            target = work / output
            target.parent.mkdir(parents=True, exist_ok=True)
            info = {'archive': archive_path.name, 'sha256': hashlib.sha256(blob).hexdigest()}
            if target.suffix == '.png':
                with decode_texture(blob) as image:
                    info['dimensions'] = list(image.size)
                    info['alphaExtrema'] = list(image.getchannel('A').getextrema())
                    info['decoder'] = 'blp-raw-bgra-v1'
                    image.save(target, optimize=True)
            else:
                target.write_bytes(blob)
            resolved[internal] = info
            del requests[internal]
        del archive
    if requests:
        raise RuntimeError(f'Missing resources: {list(requests)}')
    for record in manifest['records']:
        items = record['textures'] if args.textures else [record['model']]
        for item in items:
            item.update(resolved[item['path'].lower()])
    (work / 'sources.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps({'towers': len(manifest['records']), 'resources': len(resolved), 'stage': 'textures' if args.textures else 'models'}))


if __name__ == '__main__':
    main()
