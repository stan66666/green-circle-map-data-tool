#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
只读分析魔兽争霸 3 地图文件。

用途：
1. 解出地图 MPQ 包里的常见数据文件；
2. 解析 war3map.w3u 单位对象数据；
3. 后续整理怪物和抓取后的攻击属性表。
"""

from __future__ import annotations

import argparse
import bz2
import csv
import math
import re
import struct
import sys
import zipfile
import zlib
import sys
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from coverage_ledger import observed, diagnostic, LedgerWriteError
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO, Callable, Iterable
from xml.sax.saxutils import escape


HASH_TABLE_OFFSET = 0
HASH_NAME_A = 1
HASH_NAME_B = 2
HASH_FILE_KEY = 3

MPQ_FILE_IMPLODE = 0x00000100
MPQ_FILE_COMPRESS = 0x00000200
MPQ_FILE_ENCRYPTED = 0x00010000
MPQ_FILE_FIX_KEY = 0x00020000
MPQ_FILE_SINGLE_UNIT = 0x01000000
MPQ_FILE_SECTOR_CRC = 0x04000000
MPQ_FILE_EXISTS = 0x80000000


def build_crypt_table() -> list[int]:
    table = [0] * 0x500
    seed = 0x00100001
    for index1 in range(0x100):
        index = index1
        for _ in range(5):
            seed = (seed * 125 + 3) % 0x2AAAAB
            temp1 = (seed & 0xFFFF) << 16
            seed = (seed * 125 + 3) % 0x2AAAAB
            temp2 = seed & 0xFFFF
            table[index] = (temp1 | temp2) & 0xFFFFFFFF
            index += 0x100
    return table


CRYPT_TABLE = build_crypt_table()


def u32(value: int) -> int:
    return value & 0xFFFFFFFF


def mpq_hash(name: str, hash_type: int) -> int:
    seed1 = 0x7FED7FED
    seed2 = 0xEEEEEEEE
    normalized = name.replace("/", "\\").upper()
    for char in normalized:
        value = ord(char)
        seed1 = u32(CRYPT_TABLE[(hash_type << 8) + value] ^ (seed1 + seed2))
        seed2 = u32(value + seed1 + seed2 + (seed2 << 5) + 3)
    return seed1


def decrypt_table(data: bytes, key: int) -> bytes:
    seed = 0xEEEEEEEE
    out = bytearray()
    length = len(data) - (len(data) % 4)
    for (value,) in struct.iter_unpack("<I", data[:length]):
        seed = u32(seed + CRYPT_TABLE[0x400 + (key & 0xFF)])
        plain = u32(value ^ (key + seed))
        out.extend(struct.pack("<I", plain))
        key = u32(((~key << 21) + 0x11111111) | (key >> 11))
        seed = u32(plain + seed + (seed << 5) + 3)
    out.extend(data[length:])
    return bytes(out)


def read_c_string(buffer: bytes, offset: int) -> tuple[str, int]:
    end = buffer.find(b"\x00", offset)
    if end < 0:
        end = len(buffer)
    raw = buffer[offset:end]
    return decode_text(raw), end + 1


def decode_text(raw: bytes) -> str:
    for encoding in ("utf-8", "gb18030", "big5", "latin1"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            pass
    return raw.decode("latin1", errors="replace")


@dataclass
class HashEntry:
    name_a: int
    name_b: int
    locale: int
    platform: int
    block_index: int


@dataclass
class BlockEntry:
    offset: int
    compressed_size: int
    file_size: int
    flags: int


class MpqArchive:
    def __init__(self, path: Path):
        self.path = path
        self.data = path.read_bytes()
        self.base_offset = self.data.find(b"MPQ\x1a")
        if self.base_offset < 0:
            raise ValueError("没有找到 MPQ 头，可能不是标准魔兽地图文件。")
        self._read_header()
        self.hash_table = self._read_hash_table()
        self.block_table = self._read_block_table()

    def _read_header(self) -> None:
        start = self.base_offset
        header = self.data[start : start + 32]
        if len(header) < 32:
            raise ValueError("MPQ 头不完整。")
        (
            signature,
            self.header_size,
            self.archive_size,
            self.format_version,
            self.block_size_power,
            self.hash_table_pos,
            self.block_table_pos,
            self.hash_table_size,
            self.block_table_size,
        ) = struct.unpack("<4sIIHHIIII", header)
        if signature != b"MPQ\x1a":
            raise ValueError("MPQ 签名不正确。")
        if self.header_size < 32 or self.archive_size < self.header_size or start + self.archive_size > len(self.data):
            raise ValueError("mpq_archive_truncated_or_invalid")
        if self.block_size_power > 16 or self.hash_table_size > 1048576 or self.block_table_size > 1048576:
            raise ValueError("mpq_table_resource_limit")
        if self.hash_table_size == 0 or self.hash_table_size & (self.hash_table_size - 1):
            raise ValueError("invalid_mpq_hash_table_size")
        for pos, size in [(self.hash_table_pos, self.hash_table_size * 16), (self.block_table_pos, self.block_table_size * 16)]:
            if not self.header_size <= pos <= pos + size <= self.archive_size:
                raise ValueError("mpq_table_out_of_bounds")
        self.sector_size = 512 << self.block_size_power

    def _read_hash_table(self) -> list[HashEntry]:
        pos = self.base_offset + self.hash_table_pos
        size = self.hash_table_size * 16
        encrypted = self.data[pos : pos + size]
        decrypted = decrypt_table(encrypted, mpq_hash("(hash table)", HASH_FILE_KEY))
        entries: list[HashEntry] = []
        for values in struct.iter_unpack("<IIHHI", decrypted):
            entries.append(HashEntry(*values))
        return entries

    def _read_block_table(self) -> list[BlockEntry]:
        pos = self.base_offset + self.block_table_pos
        size = self.block_table_size * 16
        encrypted = self.data[pos : pos + size]
        decrypted = decrypt_table(encrypted, mpq_hash("(block table)", HASH_FILE_KEY))
        entries: list[BlockEntry] = []
        for values in struct.iter_unpack("<IIII", decrypted):
            entries.append(BlockEntry(*values))
        return entries

    def find_block_index(self, name: str) -> int | None:
        table_size = len(self.hash_table)
        start = mpq_hash(name, HASH_TABLE_OFFSET) & (table_size - 1)
        name_a = mpq_hash(name, HASH_NAME_A)
        name_b = mpq_hash(name, HASH_NAME_B)
        for step in range(table_size):
            entry = self.hash_table[(start + step) & (table_size - 1)]
            if entry.block_index == 0xFFFFFFFF:
                return None
            if entry.block_index == 0xFFFFFFFE:
                continue
            if entry.name_a == name_a and entry.name_b == name_b:
                return entry.block_index
        return None

    def read_file(self, name: str) -> bytes | None:
        block_index = self.find_block_index(name)
        if block_index is None:
            return None
        if block_index >= len(self.block_table):
            raise ValueError("invalid_block_index")
        block = self.block_table[block_index]
        self.validate_member(block)
        blob = self.data[
            self.base_offset + block.offset : self.base_offset + block.offset + block.compressed_size
        ]
        data = self._decode_file_blob(name, block, blob)
        if len(data) != block.file_size:
            raise ValueError("member_decoded_size_mismatch")
        return data

    def validate_member(self, block: BlockEntry) -> None:
        if not block.flags & MPQ_FILE_EXISTS:
            raise ValueError("member_block_not_present")
        if block.file_size > 256 * 1024 * 1024:
            raise NotImplementedError("member_size_resource_limit")
        if not self.header_size <= block.offset <= block.offset + block.compressed_size <= self.archive_size:
            raise ValueError("mpq_member_out_of_bounds")
        if block.file_size > 0 and block.compressed_size == 0:
            raise ValueError("nonempty_member_without_storage")

    def _decode_file_blob(self, name: str, block: BlockEntry, blob: bytes) -> bytes:
        self.validate_member(block)
        if len(blob) != block.compressed_size:
            raise ValueError("mpq_member_storage_truncated")
        # An existing, bounded zero-byte member has no sector table or key.
        if block.file_size == 0 and block.compressed_size == 0:
            return b""
        if block.flags & MPQ_FILE_ENCRYPTED:
            key = mpq_hash(Path(name.replace("\\", "/")).name, HASH_FILE_KEY)
            if block.flags & MPQ_FILE_FIX_KEY:
                key = u32((key + block.offset) ^ block.file_size)
            blob = decrypt_table(blob, key)

        if not (block.flags & (MPQ_FILE_COMPRESS | MPQ_FILE_IMPLODE)):
            return blob[: block.file_size]

        if block.flags & MPQ_FILE_SINGLE_UNIT:
            return decompress_mpq_chunk(blob, block.file_size, block.flags)

        sector_count = math.ceil(block.file_size / self.sector_size)
        offset_count = sector_count + 1
        if block.flags & MPQ_FILE_SECTOR_CRC:
            offset_count += 1
        table_size = offset_count * 4
        if len(blob) < table_size:
            raise ValueError(f"{name} 的分区表不完整。")
        offsets = list(struct.unpack(f"<{offset_count}I", blob[:table_size]))
        if offsets[0] < table_size or any(a > b for a, b in zip(offsets, offsets[1:])) or offsets[-1] > len(blob):
            raise ValueError("mpq_sector_offsets_invalid")
        result = bytearray()
        for index in range(sector_count):
            start = offsets[index]
            end = offsets[index + 1]
            part = blob[start:end]
            expected = min(self.sector_size, block.file_size - len(result))
            result.extend(decompress_mpq_chunk(part, expected, block.flags))
        return bytes(result[: block.file_size])


def decompress_mpq_chunk(chunk: bytes, expected_size: int, flags: int) -> bytes:
    if len(chunk) == expected_size and not (flags & MPQ_FILE_IMPLODE):
        return chunk
    if flags & MPQ_FILE_COMPRESS:
        if not chunk:
            raise ValueError("mpq_empty_compressed_chunk")
        compression = chunk[0]
        payload = chunk[1:]
        # 魔兽 3 地图常见为 zlib；少数地图可能用 bzip2。
        if compression == 0x02:
            decoder = zlib.decompressobj()
            result = decoder.decompress(payload, expected_size + 1)
            if len(result) > expected_size or not decoder.eof:
                raise ValueError("mpq_decompression_size_mismatch")
            return result
        if compression == 0x10:
            decoder = bz2.BZ2Decompressor()
            result = decoder.decompress(payload, max_length=expected_size + 1)
            if len(result) > expected_size or not decoder.eof:
                raise ValueError("mpq_decompression_size_mismatch")
            return result
        if compression == 0:
            return payload
        raise ValueError(f"暂不支持的 MPQ 压缩方式: 0x{compression:02X}")
    if flags & MPQ_FILE_IMPLODE:
        raise ValueError("暂不支持 PKWARE implode 压缩。")
    return chunk


def parse_wts(data: bytes) -> dict[str, str]:
    text = decode_text(data)
    strings: dict[str, str] = {}
    pattern = re.compile(r"STRING\s+(\d+)\s*\{\s*(.*?)\s*\}", re.S)
    for number, value in pattern.findall(text):
        strings[f"TRIGSTR_{number}"] = value.strip("\r\n")
    return strings


def resolve_trigstr(value: str, wts: dict[str, str]) -> str:
    if not isinstance(value, str):
        return value
    return wts.get(value, value)


@dataclass
class Modification:
    field: str
    value_type: int
    level: int
    data_pointer: int
    value: int | float | str


@dataclass
class UnitObject:
    base_id: str
    new_id: str
    modifications: list[Modification]


def read_rawcode(data: bytes, offset: int) -> tuple[str, int]:
    raw = data[offset : offset + 4]
    return raw.decode("latin1"), offset + 4


def read_i32(data: bytes, offset: int) -> tuple[int, int]:
    return struct.unpack_from("<i", data, offset)[0], offset + 4


def read_f32(data: bytes, offset: int) -> tuple[float, int]:
    return struct.unpack_from("<f", data, offset)[0], offset + 4


def parse_unit_table(data: bytes, offset: int) -> tuple[list[UnitObject], int]:
    count, offset = read_i32(data, offset)
    objects: list[UnitObject] = []
    for _ in range(count):
        base_id, offset = read_rawcode(data, offset)
        new_id, offset = read_rawcode(data, offset)
        mod_count, offset = read_i32(data, offset)
        mods: list[Modification] = []
        for _ in range(mod_count):
            field, offset = read_rawcode(data, offset)
            value_type, offset = read_i32(data, offset)
            level, offset = read_i32(data, offset)
            data_pointer, offset = read_i32(data, offset)
            if value_type == 0:
                value, offset = read_i32(data, offset)
            elif value_type in (1, 2):
                value, offset = read_f32(data, offset)
            elif value_type == 3:
                value, offset = read_c_string(data, offset)
            else:
                value, offset = read_c_string(data, offset)
            _end_token, offset = read_rawcode(data, offset)
            mods.append(Modification(field, value_type, level, data_pointer, value))
        objects.append(UnitObject(base_id, new_id, mods))
    return objects, offset


def parse_w3u(data: bytes) -> tuple[int, list[UnitObject], list[UnitObject]]:
    version, offset = read_i32(data, 0)
    original, offset = parse_unit_table(data, offset)
    custom, offset = parse_unit_table(data, offset)
    return version, original, custom


def object_to_row(obj: UnitObject, wts: dict[str, str]) -> dict[str, str]:
    fields: dict[str, object] = {}
    for mod in obj.modifications:
        if mod.level <= 1:
            fields[mod.field] = mod.value
    name = resolve_trigstr(str(fields.get("unam", "")), wts)
    proper_name = resolve_trigstr(str(fields.get("upro", "")), wts)
    tooltip = resolve_trigstr(str(fields.get("utip", "")), wts)
    attack_type = fields.get("ua1t", "")
    damage_base = fields.get("ua1b", "")
    damage_dice = fields.get("ua1d", "")
    damage_sides = fields.get("ua1s", "")
    damage_text = calc_damage_text(damage_base, damage_dice, damage_sides)
    return {
        "新ID": obj.new_id,
        "基础ID": obj.base_id,
        "名称": str(name),
        "称谓": str(proper_name),
        "提示": str(tooltip),
        "生命": str(fields.get("uhpm", "")),
        "护甲": str(fields.get("udef", "")),
        "防御类型": str(fields.get("udty", "")),
        "移动速度": str(fields.get("umvs", "")),
        "攻击类型": str(attack_type),
        "基础伤害": str(damage_base),
        "骰子数量": str(damage_dice),
        "骰子面数": str(damage_sides),
        "攻击力范围": damage_text,
        "攻击间隔": str(fields.get("ua1c", "")),
        "攻击范围": str(fields.get("ua1r", "")),
        "目标允许": str(fields.get("ua1z", "")),
        "分类": str(fields.get("utyp", "")),
        "技能": str(fields.get("uabi", "")),
        "所有修改字段": ";".join(sorted({mod.field for mod in obj.modifications})),
    }


def calc_damage_text(base: object, dice: object, sides: object) -> str:
    try:
        b = int(float(base))
        d = int(float(dice))
        s = int(float(sides))
    except (TypeError, ValueError):
        return ""
    if d <= 0 or s <= 0:
        return str(b)
    return f"{b + d}-{b + d * s}"


ATTACK_TYPE_ZH = {
    "normal": "普通",
    "pierce": "穿刺",
    "magic": "魔法",
    "chaos": "混乱",
    "hero": "通用",
    "siege": "攻城",
    "spells": "技能",
}


DEF_TYPE_ZH = {
    "small": "物理",
    "medium": "抗性",
    "large": "魔法",
    "divine": "神圣",
    "hero": "通用",
    "fort": "城甲",
    "normal": "普通",
    "none": "无",
}


def strip_war3_color(value: str) -> str:
    value = re.sub(r"\|c[0-9a-fA-F]{8}", "", value)
    value = value.replace("|r", "").replace("|R", "")
    value = value.replace("|n", " ")
    return value.strip().strip('"')


def rawcode_from_int_literal(value: str) -> str:
    number = int(value[1:], 16)
    raw = number.to_bytes(4, "big")
    return raw.decode("latin1")


def parse_slk_value(value: str) -> str:
    if value.startswith('"') and value.endswith('"'):
        return value[1:-1].replace('""', '"')
    return value


def parse_slk(path: Path) -> dict[str, dict[str, str]]:
    """读取 Warcraft 的 SYLK 表。第一行数据是字段名，后续行用第一列做 ID。"""
    headers: dict[int, str] = {}
    rows: dict[int, dict[str, str]] = {}
    last_x: int | None = None
    last_y = 1
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line.startswith("C;"):
            continue
        x: int | None = None
        y: int | None = None
        value: str | None = None
        for part in line.split(";")[1:]:
            if part.startswith("X"):
                x = int(part[1:])
                last_x = x
            elif part.startswith("Y"):
                y = int(part[1:])
            elif part.startswith("K"):
                value = parse_slk_value(part[1:])
        if x is None:
            x = last_x
        if x is None or value is None:
            continue
        if y is None:
            y = last_y
        else:
            last_y = y
        if y == 1:
            headers[x] = value
            continue
        key = headers.get(x, str(x))
        rows.setdefault(y, {})[key] = value

    by_id: dict[str, dict[str, str]] = {}
    for row in rows.values():
        first_key = next(iter(row), "")
        unit_id = row.get(first_key, "")
        if unit_id:
            by_id[unit_id] = row
    return by_id


def parse_txt_sections(path: Path) -> dict[str, dict[str, str]]:
    sections: dict[str, dict[str, str]] = {}
    current: str | None = None
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            sections.setdefault(current, {})
            continue
        if current and "=" in line:
            key, value = line.split("=", 1)
            sections[current][key] = value.strip().strip('"')
    return sections


def merge_txt_sections(paths: Iterable[Path]) -> dict[str, dict[str, str]]:
    merged: dict[str, dict[str, str]] = {}
    for path in paths:
        if not path.exists():
            continue
        for unit_id, fields in parse_txt_sections(path).items():
            merged.setdefault(unit_id, {}).update(fields)
    return merged


def to_int_text(value: str) -> str:
    if value == "":
        return ""
    try:
        number = float(value)
    except ValueError:
        return value
    if number.is_integer():
        return str(int(number))
    return str(number)


def calc_damage_range_for_slot(weapon: dict[str, str], slot: int) -> str:
    raw_values = [
        weapon.get(f"dmgplus{slot}", ""),
        weapon.get(f"dice{slot}", ""),
        weapon.get(f"sides{slot}", ""),
    ]
    if all(value in {"", "-", None} for value in raw_values):
        return ""

    def numeric_or_zero(value: object) -> int:
        if value in {"", "-", None}:
            return 0
        return int(float(value))

    try:
        base, dice, sides = (numeric_or_zero(value) for value in raw_values)
    except (TypeError, ValueError):
        return ""
    if dice <= 0 or sides <= 0:
        return str(base)
    return f"{base + dice}-{base + dice * sides}"


def visible_attack_slots(weapon: dict[str, str]) -> list[int]:
    slots: list[int] = []
    for slot in (1, 2):
        suffix = str(slot)
        has_attack_data = any(
            weapon.get(f"{field}{suffix}", "") != ""
            for field in ("atkType", "dmgplus", "dice", "sides", "cool", "rangeN", "weapTp", "targs")
        )
        if not has_attack_data:
            continue

        show_ui = weapon.get(f"showUI{suffix}", "")
        if show_ui != "":
            try:
                if float(show_ui) <= 0:
                    continue
            except ValueError:
                if show_ui.strip().lower() in {"false", "no"}:
                    continue
        slots.append(slot)
    return slots


def combine_attack_slots(weapon: dict[str, str], value_getter: Callable[[int], str]) -> str:
    values: list[tuple[int, str]] = []
    for slot in visible_attack_slots(weapon):
        value = value_getter(slot)
        if value != "":
            values.append((slot, value))
    if not values:
        return ""
    if len(values) == 1:
        return values[0][1]
    return "；".join(f"{slot}:{value}" for slot, value in values)


def calc_damage_range(weapon: dict[str, str]) -> str:
    return combine_attack_slots(weapon, lambda slot: calc_damage_range_for_slot(weapon, slot))


def attack_type_text(weapon: dict[str, str], slot: int) -> str:
    attack_type = weapon.get(f"atkType{slot}", "")
    return ATTACK_TYPE_ZH.get(attack_type, attack_type)


def attack_max_damage(weapon: dict[str, str], slot: int) -> float:
    try:
        base = float(weapon.get(f"dmgplus{slot}", ""))
        dice = float(weapon.get(f"dice{slot}", ""))
        sides = float(weapon.get(f"sides{slot}", ""))
    except (TypeError, ValueError):
        return -1
    if dice <= 0 or sides <= 0:
        return base
    return base + dice * sides


def selected_attack_slot(weapon: dict[str, str]) -> int | None:
    slots = visible_attack_slots(weapon)
    if not slots:
        return None
    if len(slots) == 1:
        return slots[0]

    # 玩家摘要只展示一条攻击，取实际伤害最高的可见攻击栏；
    # 其余攻击栏仍由上层证据结构逐栏保留。
    slots_with_damage = [slot for slot in slots if calc_damage_range_for_slot(weapon, slot)]
    candidate_slots = slots_with_damage or slots
    return max(candidate_slots, key=lambda slot: (attack_max_damage(weapon, slot), -slot))


def unit_display_name(unit_id: str, ui: dict[str, str], txt: dict[str, dict[str, str]]) -> str:
    if unit_id in txt and txt[unit_id].get("Name"):
        return strip_war3_color(txt[unit_id]["Name"])
    name_key = ui.get("name", "")
    if name_key and name_key in txt and txt[name_key].get("Name"):
        return strip_war3_color(txt[name_key]["Name"])
    return strip_war3_color(name_key) or unit_id


def unit_data_row(
    unit_id: str,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    txt_rows: dict[str, dict[str, str]],
) -> dict[str, str]:
    ui = ui_rows.get(unit_id, {})
    balance = balance_rows.get(unit_id, {})
    weapon = weapon_rows.get(unit_id, {})
    def_type = balance.get("defType", "")
    slot = selected_attack_slot(weapon)
    slot_text = "" if slot is None else str(slot)
    return {
        "单位ID": unit_id,
        "名称": unit_display_name(unit_id, ui, txt_rows),
        "等级": to_int_text(balance.get("level", "")),
        "生命": to_int_text(balance.get("HP", "")),
        "护甲值": to_int_text(balance.get("def", "0")),
        "护甲类型": DEF_TYPE_ZH.get(def_type, def_type),
        "移动速度": to_int_text(balance.get("spd", "")),
        "攻击力": calc_damage_range_for_slot(weapon, slot) if slot is not None else "",
        "攻击类型": attack_type_text(weapon, slot) if slot is not None else "",
        "攻击间隔": to_int_text(weapon.get(f"cool{slot}", "")) if slot is not None else "",
        "攻击范围": to_int_text(weapon.get(f"rangeN{slot}", "")) if slot is not None else "",
        "武器类型": weapon.get(f"weapTp{slot}", "") if slot is not None else "",
        "目标允许": weapon.get(f"targs{slot}", "") if slot is not None else "",
        "选定攻击槽": slot_text,
        "攻击力明细": calc_damage_range(weapon),
        "攻击类型明细": combine_attack_slots(weapon, lambda slot: attack_type_text(weapon, slot)),
        "攻击间隔明细": combine_attack_slots(weapon, lambda slot: to_int_text(weapon.get(f"cool{slot}", ""))),
        "攻击范围明细": combine_attack_slots(weapon, lambda slot: to_int_text(weapon.get(f"rangeN{slot}", ""))),
        "模型": ui.get("file", ""),
    }


CN_NUM = {
    "零": 0,
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
}


def parse_chinese_wave_number(text: str) -> int | None:
    match = re.search(r"第([一二三四五六七八九十]+)波", text)
    if not match:
        return None
    value = match.group(1)
    if value == "十":
        return 10
    if "十" in value:
        left, right = value.split("十", 1)
        tens = CN_NUM.get(left, 1) if left else 1
        ones = CN_NUM.get(right, 0) if right else 0
        return tens * 10 + ones
    return CN_NUM.get(value)


def find_function_blocks(script_text: str) -> list[tuple[int, int, list[str]]]:
    lines = script_text.splitlines()
    blocks: list[tuple[int, int, list[str]]] = []
    start = 0
    while start < len(lines):
        if not lines[start].startswith("function "):
            start += 1
            continue
        end = start + 1
        while end < len(lines) and lines[end] != "endfunction":
            end += 1
        if end < len(lines):
            blocks.append((start + 1, end + 1, lines[start : end + 1]))
        start = end + 1
    return blocks


def extract_wave_rows(
    script_path: Path,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    txt_rows: dict[str, dict[str, str]],
) -> list[dict[str, str]]:
    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    rows: list[dict[str, str]] = []
    last_normal_wave = 0
    special_trigger_units = extract_special_trigger_units(script_text)

    for start_line, _end_line, block in find_function_blocks(script_text):
        joined = "\n".join(block)
        if "波开始" not in joined:
            continue
        display_line = next(
            (
                line
                for line in block
                if "波开始" in line
                and "|c008000FF" in line
                and "DisplayTextToForce" in line
            ),
            "",
        )
        if not display_line:
            continue
        wave_no = parse_chinese_wave_number(display_line)
        is_boss = "BOSS波开始" in display_line or "Boss波开始" in display_line
        if wave_no is not None:
            last_normal_wave = max(last_normal_wave, wave_no)
            wave_label = f"第{wave_no}波"
        elif is_boss:
            db_match = re.search(r"set DB=(\d+)", joined)
            wave_no = int(db_match.group(1)) if db_match else last_normal_wave + 1
            wave_label = f"第{wave_no}波BOSS"
            if "熊猫" in display_line:
                wave_label = f"第{wave_no}波熊猫BOSS"
        else:
            continue

        current_c4 = ""
        current_trigger = ""
        seen: set[tuple[str, str, str, str]] = set()
        for offset, line in enumerate(block):
            line_no = start_line + offset
            c4_match = re.search(r'set C4="([^"]+)"', line)
            if c4_match:
                current_c4 = c4_match.group(1)
            trig_match = re.search(r"call EnableTrigger\((RT|RU|RV)\)", line)
            if trig_match:
                current_trigger = trig_match.group(1)
            special_trig_match = re.search(r"call EnableTrigger\((VP)\)", line)
            if special_trig_match:
                current_trigger = special_trig_match.group(1)

            candidates: list[tuple[str, str]] = []
            if special_trig_match:
                for unit_id in special_trigger_units.get(special_trig_match.group(1), []):
                    candidates.append((unit_id, f"{special_trig_match.group(1)}特殊刷怪"))
            ul_match = re.search(r"set Ul=(\$[0-9A-Fa-f]{8})", line)
            if ul_match:
                candidates.append((rawcode_from_int_literal(ul_match.group(1)), "Ul刷怪"))
            for create_match in re.finditer(
                r"CreateNUnitsAtLoc(?:FacingLocBJ)?\([^,]+,(\$[0-9A-Fa-f]{8}),Player\(11\)",
                line,
            ):
                candidates.append((rawcode_from_int_literal(create_match.group(1)), "直接创建"))

            for unit_id, source in candidates:
                key = (str(wave_no), unit_id, current_c4, source)
                if key in seen:
                    continue
                seen.add(key)
                row = {
                    "波次": str(wave_no),
                    "波次标签": wave_label,
                    "脚本类型": current_c4,
                    "刷怪触发": current_trigger,
                    "来源": source,
                    "脚本行": str(line_no),
                }
                row.update(unit_data_row(unit_id, ui_rows, balance_rows, weapon_rows, txt_rows))
                rows.append(row)

    return rows


def extract_special_trigger_units(script_text: str) -> dict[str, list[str]]:
    """少数波次先启用定时器，再由定时器函数反复改 Ul。这里补出这类隐藏 rawcode。"""
    result: dict[str, list[str]] = {}
    for _start_line, _end_line, block in find_function_blocks(script_text):
        if not block or not block[0].startswith("function BbV "):
            continue
        units: list[str] = []
        for line in block:
            match = re.search(r"set Ul=(\$[0-9A-Fa-f]{8})", line)
            if match:
                unit_id = rawcode_from_int_literal(match.group(1))
                if unit_id not in units:
                    units.append(unit_id)
        result["VP"] = units
    return result


def capturable_by_level(level_text: str) -> bool:
    try:
        return int(float(level_text)) <= 12
    except ValueError:
        return False


def build_capture_rows(wave_rows: list[dict[str, str]]) -> list[dict[str, str]]:
    by_unit: dict[str, dict[str, str]] = {}
    waves_by_unit: dict[str, set[str]] = {}
    for row in wave_rows:
        unit_id = row["单位ID"]
        by_unit.setdefault(unit_id, row)
        waves_by_unit.setdefault(unit_id, set()).add(row["波次标签"])

    result: list[dict[str, str]] = []
    for unit_id, row in sorted(by_unit.items(), key=lambda item: (int(item[1].get("等级") or 999), item[0])):
        can_capture = capturable_by_level(row.get("等级", ""))
        result.append(
            {
                "单位ID": unit_id,
                "名称": row["名称"],
                "出现波次": "、".join(sorted(waves_by_unit[unit_id], key=lambda x: int(re.search(r"\d+", x).group(0)))),
                "等级": row["等级"],
                "生命": row["生命"],
                "护甲类型": row["护甲类型"],
                "护甲值": row["护甲值"],
                "被兽王抓取": "可抓" if can_capture else "不可抓",
                "被伏魔抓取": "可抓" if can_capture else "不可抓",
                "抓后基础攻击力": row["攻击力"],
                "抓后攻击类型": row["攻击类型"],
                "抓后攻击间隔": row["攻击间隔"],
                "抓后攻击范围": row["攻击范围"],
                "说明": (
                    "脚本只改归属并加随从技能/天赋，基础攻击力和攻击类型沿用该单位自身数据。"
                    if can_capture
                    else "脚本限制抓取等级 <= 12，英雄和指定BOSS除外。"
                ),
            }
        )
    return result


def build_pet_rows(
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    txt_rows: dict[str, dict[str, str]],
) -> list[dict[str, str]]:
    pet_skill_map = {
        "n085": "青蛙：随机腐蚀术 / 爆冰术",
        "n086": "飞翔的绵羊：随机多重攻击 / 嗜血术",
        "n08F": "小火箭：随机急速炮弹 / 晕眩炮弹",
    }
    rows: list[dict[str, str]] = []
    for unit_id, note in pet_skill_map.items():
        row = unit_data_row(unit_id, ui_rows, balance_rows, weapon_rows, txt_rows)
        rows.append(
            {
                "单位ID": unit_id,
                "名称": row["名称"],
                "生命": row["生命"],
                "护甲类型": row["护甲类型"],
                "抓后基础攻击力": row["攻击力"],
                "抓后攻击类型": row["攻击类型"],
                "抓后攻击间隔": row["攻击间隔"],
                "抓后攻击范围": row["攻击范围"],
                "抓取逻辑": "A0QV 宠物捕获；成功后 SetUnitOwner 给玩家并加入宠物数组 Rx",
                "随机技能": note,
            }
        )
    return rows


def write_csv(path: Path, rows: list[dict[str, str]]) -> bool:
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        if not rows:
            path.write_text("", encoding="utf-8-sig")
            return True
        with path.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)
        return True
    except PermissionError:
        # 常见原因是用户正用 WPS/Excel 打开旧 CSV。保留旧文件，继续生成 Excel。
        print(f"[WARN] CSV 被占用，已保留旧文件并跳过覆盖: {path}")
        return False


CLEAN_COLUMNS = [
    "波次",
    "怪物名称",
    "等级",
    "生命值",
    "护甲值",
    "护甲类型",
    "移动速度",
    "攻击力",
    "攻击类型",
    "攻击间隔",
    "攻击范围",
    "是否Boss/特殊怪",
    "备注",
]

TEXT_COLUMNS = {"攻击力", "怪物名称", "护甲类型", "攻击类型", "是否Boss/特殊怪", "备注"}


def build_clean_wave_rows(wave_rows: list[dict[str, str]]) -> list[dict[str, str]]:
    """把调试字段很多的原始波次表整理成玩家查看用字段。"""

    def sort_key(row: dict[str, str]) -> tuple[int, str]:
        try:
            wave = int(float(row.get("波次", "9999")))
        except ValueError:
            wave = 9999
        return wave, row.get("名称", "")

    clean_rows: list[dict[str, str]] = []
    for row in sorted(wave_rows, key=sort_key):
        label = row.get("波次标签", "")
        source = row.get("来源", "")
        script_type = row.get("脚本类型", "")
        is_boss = "BOSS" in label.upper() or "BOSS" in script_type.upper()
        is_special = is_boss or source != "Ul刷怪"
        if is_boss:
            marker = "Boss"
        elif is_special:
            marker = "特殊怪"
        else:
            marker = ""

        notes: list[str] = []
        if "熊猫" in label:
            notes.append("最终熊猫BOSS")
        elif is_boss:
            notes.append("BOSS波")
        if source == "直接创建":
            notes.append("同波额外出现")
        elif "特殊刷怪" in source:
            notes.append("特殊刷怪机制")

        clean_rows.append(
            {
                "波次": row.get("波次", ""),
                "怪物名称": row.get("名称", ""),
                "等级": row.get("等级", ""),
                "生命值": row.get("生命", ""),
                "护甲值": row.get("护甲值", ""),
                "护甲类型": row.get("护甲类型", ""),
                "移动速度": row.get("移动速度", ""),
                "攻击力": row.get("攻击力", ""),
                "攻击类型": row.get("攻击类型", ""),
                "攻击间隔": row.get("攻击间隔", ""),
                "攻击范围": row.get("攻击范围", ""),
                "是否Boss/特殊怪": marker,
                "备注": "；".join(notes),
            }
        )
    return clean_rows


def xml_escape_text(value: object) -> str:
    text = "" if value is None else str(value)
    # XML 1.0 不允许大部分控制字符，地图字符串里偶尔会混进不可见字符。
    text = "".join(ch for ch in text if ch in "\t\n\r" or ord(ch) >= 32)
    return escape(text)


def xml_escape_attr(value: object) -> str:
    return xml_escape_text(value).replace('"', "&quot;")


def column_letter(index: int) -> str:
    result = ""
    while index:
        index, remainder = divmod(index - 1, 26)
        result = chr(65 + remainder) + result
    return result


def display_width(value: object) -> int:
    text = "" if value is None else str(value)
    width = 0
    for char in text:
        width += 2 if ord(char) > 127 else 1
    return width


def is_number_text(value: object) -> bool:
    if value is None:
        return False
    text = str(value).strip()
    if not text:
        return False
    if re.fullmatch(r"-?\d+(?:\.\d+)?", text):
        return True
    return False


def sheet_xml(rows: list[dict[str, str]], columns: list[str], force_text_columns: set[str]) -> str:
    max_row = max(1, len(rows) + 1)
    max_col = max(1, len(columns))
    dimension = f"A1:{column_letter(max_col)}{max_row}"

    widths = []
    for index, column in enumerate(columns, start=1):
        max_width = display_width(column)
        for row in rows:
            max_width = max(max_width, display_width(row.get(column, "")))
        widths.append(min(max(max_width + 2, 8), 60))

    parts = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
        f'<dimension ref="{dimension}"/>',
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
        'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
        "<cols>",
    ]
    for index, width in enumerate(widths, start=1):
        parts.append(f'<col min="{index}" max="{index}" width="{width}" customWidth="1"/>')
    parts.append("</cols>")
    parts.append("<sheetData>")

    parts.append('<row r="1">')
    for col_index, column in enumerate(columns, start=1):
        cell_ref = f"{column_letter(col_index)}1"
        parts.append(
            f'<c r="{cell_ref}" t="inlineStr" s="2"><is><t>{xml_escape_text(column)}</t></is></c>'
        )
    parts.append("</row>")

    for row_index, row in enumerate(rows, start=2):
        parts.append(f'<row r="{row_index}">')
        for col_index, column in enumerate(columns, start=1):
            value = row.get(column, "")
            cell_ref = f"{column_letter(col_index)}{row_index}"
            if column not in force_text_columns and is_number_text(value):
                parts.append(f'<c r="{cell_ref}"><v>{xml_escape_text(value)}</v></c>')
            else:
                parts.append(
                    f'<c r="{cell_ref}" t="inlineStr" s="1"><is><t>{xml_escape_text(value)}</t></is></c>'
                )
        parts.append("</row>")
    parts.append("</sheetData>")
    parts.append(f'<autoFilter ref="{dimension}"/>')
    parts.append("</worksheet>")
    return "".join(parts)


def workbook_xml(sheet_names: list[str]) -> str:
    sheets = []
    for index, name in enumerate(sheet_names, start=1):
        sheets.append(
            f'<sheet name="{xml_escape_attr(name)}" sheetId="{index}" r:id="rId{index}"/>'
        )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        "<sheets>"
        + "".join(sheets)
        + "</sheets></workbook>"
    )


def workbook_rels_xml(sheet_count: int) -> str:
    rels = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    ]
    for index in range(1, sheet_count + 1):
        rels.append(
            f'<Relationship Id="rId{index}" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
            f'Target="worksheets/sheet{index}.xml"/>'
        )
    rels.append(
        f'<Relationship Id="rId{sheet_count + 1}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" '
        'Target="styles.xml"/>'
    )
    rels.append("</Relationships>")
    return "".join(rels)


def content_types_xml(sheet_count: int) -> str:
    overrides = [
        '<Override PartName="/xl/workbook.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/styles.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ]
    for index in range(1, sheet_count + 1):
        overrides.append(
            f'<Override PartName="/xl/worksheets/sheet{index}.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        + "".join(overrides)
        + "</Types>"
    )


def styles_xml() -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
        '<fills count="2"><fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill></fills>'
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="3">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
        '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        "</styleSheet>"
    )


def write_excel_workbook(path: Path, clean_rows: list[dict[str, str]], raw_rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw_columns = list(raw_rows[0].keys()) if raw_rows else []
    sheets = [
        ("干净版数据", clean_rows, CLEAN_COLUMNS, TEXT_COLUMNS),
        ("原始数据", raw_rows, raw_columns, set(raw_columns)),
    ]

    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types_xml(len(sheets)))
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="xl/workbook.xml"/></Relationships>',
        )
        zf.writestr("xl/workbook.xml", workbook_xml([sheet[0] for sheet in sheets]))
        zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels_xml(len(sheets)))
        zf.writestr("xl/styles.xml", styles_xml())
        for index, (_name, rows, columns, text_columns) in enumerate(sheets, start=1):
            zf.writestr(
                f"xl/worksheets/sheet{index}.xml",
                sheet_xml(rows, columns, text_columns),
            )


def markdown_table(rows: list[dict[str, str]], columns: list[str], max_rows: int | None = None) -> str:
    shown = rows if max_rows is None else rows[:max_rows]
    lines = ["|" + "|".join(columns) + "|", "|" + "|".join(["---"] * len(columns)) + "|"]
    for row in shown:
        values = [str(row.get(col, "")).replace("|", "/") for col in columns]
        lines.append("|" + "|".join(values) + "|")
    if max_rows is not None and len(rows) > max_rows:
        lines.append(f"\n（仅预览前 {max_rows} 行，完整数据看 CSV。）")
    return "\n".join(lines)


def write_analysis_outputs(out_dir: Path) -> None:
    extract_dir = out_dir / "extracted"
    ui_rows = parse_slk(extract_dir / "Units__UnitUI.slk")
    balance_rows = parse_slk(extract_dir / "Units__UnitBalance.slk")
    weapon_rows = parse_slk(extract_dir / "Units__UnitWeapons.slk")
    txt_rows = merge_txt_sections(
        [
            extract_dir / "Units__CampaignUnitStrings.txt",
            extract_dir / "Units__HumanUnitStrings.txt",
            extract_dir / "Units__OrcUnitStrings.txt",
            extract_dir / "Units__UndeadUnitStrings.txt",
            extract_dir / "Units__NightElfUnitStrings.txt",
            extract_dir / "Units__NeutralUnitStrings.txt",
            extract_dir / "Units__CustomUnitStrings.txt",
        ]
    )

    wave_rows = extract_wave_rows(extract_dir / "war3map.j", ui_rows, balance_rows, weapon_rows, txt_rows)
    capture_rows = build_capture_rows(wave_rows)
    pet_rows = build_pet_rows(ui_rows, balance_rows, weapon_rows, txt_rows)
    clean_wave_rows = build_clean_wave_rows(wave_rows)

    write_csv(out_dir / "怪物波次数据.csv", wave_rows)
    write_csv(out_dir / "兽王伏魔抓取后攻击数据.csv", capture_rows)
    write_csv(out_dir / "宠物捕获数据.csv", pet_rows)
    excel_path = out_dir / "绿色循环圈怪物数据.xlsx"
    write_excel_workbook(excel_path, clean_wave_rows, wave_rows)

    summary = [
        "# 绿色循环圈外传地图数据整理",
        "",
        "## 说明",
        "",
        "- 地图没有 `war3map.w3u`，单位数据来自 `Units\\UnitData.slk`、`UnitBalance.slk`、`UnitWeapons.slk`、`UnitUI.slk` 和 `CampaignUnitStrings.txt`。",
        "- 怪物波次来自 `war3map.j` 里的刷怪脚本。",
        "- 兽王/伏魔抓取随从时，脚本把目标单位改为玩家所有，并加随从技能/天赋；没有直接改基础攻击力和攻击类型，所以抓后基础攻击沿用原怪物数据。",
        "",
        "## 文件",
        "",
        "- `怪物波次数据.csv`：完整波次怪物表。",
        "- `兽王伏魔抓取后攻击数据.csv`：各怪物被兽王/伏魔抓取后的基础攻击表。",
        "- `宠物捕获数据.csv`：A0QV 宠物捕获三种宠物的数据。",
        "- `绿色循环圈怪物数据.xlsx`：玩家查看用 Excel，包含“干净版数据”和“原始数据”两个工作表。",
        "",
        "## 怪物波次预览",
        "",
        markdown_table(
            clean_wave_rows,
            ["波次", "怪物名称", "等级", "生命值", "护甲值", "护甲类型", "移动速度", "攻击力", "攻击类型"],
            max_rows=60,
        ),
        "",
        "## 抓取后攻击预览",
        "",
        markdown_table(
            capture_rows,
            ["单位ID", "名称", "出现波次", "等级", "被兽王抓取", "被伏魔抓取", "抓后基础攻击力", "抓后攻击类型"],
            max_rows=80,
        ),
        "",
        "## 宠物捕获预览",
        "",
        markdown_table(
            pet_rows,
            ["单位ID", "名称", "生命", "抓后基础攻击力", "抓后攻击类型", "随机技能"],
            max_rows=None,
        ),
        "",
    ]
    (out_dir / "绿色循环圈数据整理.md").write_text("\n".join(summary), encoding="utf-8")
    print(f"怪物波次表: {out_dir / '怪物波次数据.csv'} ({len(wave_rows)} 行)")
    print(f"抓取后攻击表: {out_dir / '兽王伏魔抓取后攻击数据.csv'} ({len(capture_rows)} 行)")
    print(f"宠物捕获表: {out_dir / '宠物捕获数据.csv'} ({len(pet_rows)} 行)")
    print(f"Excel 干净版: {excel_path} ({len(clean_wave_rows)} 行)")
    print(f"Markdown 汇总: {out_dir / '绿色循环圈数据整理.md'}")


KNOWN_FILES = [
    "Units\\AbilityBuffData.slk",
    "(listfile)",
    "war3map.w3i",
    "war3map.wts",
    "war3map.w3u",
    "war3map.w3a",
    "war3map.w3t",
    "war3map.w3q",
    "war3map.w3h",
    "war3map.j",
    "scripts\\war3map.j",
    "war3map.wtg",
    "war3map.wct",
    "war3mapUnits.doo",
    "war3mapMisc.txt",
    "war3mapSkin.txt",
    "war3mapExtra.txt",
    "war3map.doo",
    "war3mapUnits.doo",
    "war3map.w3e",
    "war3map.wpm",
    "war3map.shd",
    "war3map.mmp",
    "war3mapMap.blp",
    "war3mapPreview.tga",
    "war3map.imp",
    "Units\\UnitData.slk",
    "Units\\UnitUI.slk",
    "Units\\UnitBalance.slk",
    "Units\\UnitWeapons.slk",
    "Units\\UnitAbilities.slk",
    "Units\\UnitMetaData.slk",
    "Units\\UnitFunc.txt",
    "Units\\UnitStrings.txt",
    "Units\\HumanUnitFunc.txt",
    "Units\\HumanUnitStrings.txt",
    "Units\\OrcUnitFunc.txt",
    "Units\\OrcUnitStrings.txt",
    "Units\\UndeadUnitFunc.txt",
    "Units\\UndeadUnitStrings.txt",
    "Units\\NightElfUnitFunc.txt",
    "Units\\NightElfUnitStrings.txt",
    "Units\\NeutralUnitFunc.txt",
    "Units\\NeutralUnitStrings.txt",
    "Units\\CampaignUnitFunc.txt",
    "Units\\CampaignUnitStrings.txt",
    "Units\\CustomUnitFunc.txt",
    "Units\\CustomUnitStrings.txt",
    "Units\\CommandFunc.txt",
    "Units\\CommandStrings.txt",
    "Units\\AbilityData.slk",
    "Units\\AbilityFunc.txt",
    "Units\\AbilityStrings.txt",
    "Units\\CampaignAbilityFunc.txt",
    "Units\\CampaignAbilityStrings.txt",
    "Units\\CommonAbilityStrings.txt",
    "Units\\HumanAbilityFunc.txt",
    "Units\\HumanAbilityStrings.txt",
    "Units\\OrcAbilityFunc.txt",
    "Units\\OrcAbilityStrings.txt",
    "Units\\UndeadAbilityFunc.txt",
    "Units\\UndeadAbilityStrings.txt",
    "Units\\NightElfAbilityFunc.txt",
    "Units\\NightElfAbilityStrings.txt",
    "Units\\NeutralAbilityFunc.txt",
    "Units\\NeutralAbilityStrings.txt",
    "Units\\ItemAbilityFunc.txt",
    "Units\\ItemAbilityStrings.txt",
    "Units\\ItemData.slk",
    "Units\\ItemFunc.txt",
    "Units\\ItemStrings.txt",
    "Units\\UpgradeData.slk",
    "Units\\CampaignUpgradeData.slk",
    "Units\\UpgradeStrings.txt",
    "Units\\CampaignUpgradeStrings.txt",
    "Units\\UpgradeFunc.txt",
    "Units\\CampaignUpgradeFunc.txt",
]

CORE_FILES = {
    "war3map.j",
    "war3map.wts",
    "war3map.w3a",
    "Units\\UnitData.slk",
    "Units\\UnitUI.slk",
    "Units\\UnitBalance.slk",
    "Units\\UnitWeapons.slk",
    "Units\\UnitAbilities.slk",
    "Units\\AbilityData.slk",
    "Units\\UpgradeData.slk",
    "Units\\CampaignUnitStrings.txt",
}


def unique_names(names: Iterable[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for name in names:
        key = name.replace("/", "\\").lower()
        if key not in seen:
            result.append(name)
            seen.add(key)
    return result


def extract_known_files(archive: MpqArchive, out_dir: Path) -> dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    names = list(KNOWN_FILES)
    try:
        listfile_data = observed("extract_listfile", archive.read_file, "(listfile)", stage="read")
    except LedgerWriteError:
        raise
    except Exception as exc:
        diagnostic("extract_listfile", "read_failed", error=exc)
        listfile_data = None
    if listfile_data:
        names.extend(
            line.strip()
            for line in decode_text(listfile_data).splitlines()
            if line.strip()
        )
    extracted: dict[str, Path] = {}
    for name in unique_names(names):
        try:
            data = observed("extract_member:" + name, archive.read_file, name, stage="read")
        except LedgerWriteError:
            raise
        except Exception as exc:
            if name in CORE_FILES:
                print(f"[WARN] 读取失败 {name}: {exc}")
            continue
        if data is None:
            diagnostic("extract_member:" + name, "not_attempted", reason="member_probe_absent")
            continue
        safe_name = name.replace("\\", "__").replace("/", "__").replace(":", "_")
        path = out_dir / safe_name
        path.write_bytes(data)
        extracted[name] = path
    return extracted


def write_units_csv(w3u_path: Path, wts_path: Path | None, out_path: Path) -> None:
    wts = parse_wts(wts_path.read_bytes()) if wts_path and wts_path.exists() else {}
    _version, original, custom = parse_w3u(w3u_path.read_bytes())
    rows = []
    for obj in original + custom:
        rows.append(object_to_row(obj, wts))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0].keys()) if rows else [])
        writer.writeheader()
        writer.writerows(rows)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("map", type=Path, help="w3x/w3m 地图文件路径")
    parser.add_argument("--out", type=Path, default=Path("输出_绿色循环圈数据"))
    args = parser.parse_args(argv)

    archive = MpqArchive(args.map)
    extract_dir = args.out / "extracted"
    extracted = extract_known_files(archive, extract_dir)
    print(f"MPQ 起始偏移: {archive.base_offset}")
    print(f"哈希表: {len(archive.hash_table)} 项；块表: {len(archive.block_table)} 项")
    print(f"已解出文件: {len(extracted)} 个")
    for name, path in sorted(extracted.items()):
        print(f"  {name} -> {path}")

    w3u = extracted.get("war3map.w3u")
    if w3u:
        wts = extracted.get("war3map.wts")
        write_units_csv(w3u, wts, args.out / "units_all.csv")
        print(f"单位字段表: {args.out / 'units_all.csv'}")
    else:
        print("[WARN] 没有找到 war3map.w3u，无法解析单位对象。")

    required = [
        args.out / "extracted" / "Units__UnitUI.slk",
        args.out / "extracted" / "Units__UnitBalance.slk",
        args.out / "extracted" / "Units__UnitWeapons.slk",
        args.out / "extracted" / "war3map.j",
    ]
    if all(path.exists() for path in required):
        write_analysis_outputs(args.out)
    else:
        print("[WARN] 缺少 SLK 或脚本文件，跳过整理表格。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
