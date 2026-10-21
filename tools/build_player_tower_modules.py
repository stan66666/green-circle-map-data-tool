#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成不含底层编号和代码的中文塔模块。"""

from __future__ import annotations

import argparse
import csv
import hashlib
import importlib.util
import json
import re
import shutil
import sys
from copy import deepcopy
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
ANALYZER_PATH = ROOT / "tools" / "analyze_w3x.py"
TOOLS_DIR = ROOT / "tools"
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

from import_map_version import parse_w3a_ability_mods
from skill_mechanisms import build_contract, extract_mechanisms
from skill_source_decisions import apply_source_decisions
from mammoth_damage_text import resolve_mammoth_damage
from reviewed_combat_rules import reviewed_combat_rules
from verified_tower_damage_text import resolve_verified_tower_damage
from bounded_combat_review import load_bounded_combat_review

EXCLUDED_HERO_TOWER_IDS = {"h02S"}
BUILDER_CONTROL_ABILITY_IDS = {"A03C", "A04B", "A04C", "A04D", "A072"}
SAMPLE_NAMES = ("风神.md", "枪神.md", "猛犸.md")
UNKNOWN = "未找到"

# 这些是地图自定义技能从魔兽基础技能继承、但自身对象行没有重复保存的值。
# 只保留当前实际用到并已从本机 War3Patch.mpq 核对过的字段。
PLAYER_BASE_ABILITY_DEFAULTS: dict[str, dict[str, str]] = {
    "AHbh": {"DataC1": "25"},
    "Aroc": {"DataA1": "25"},
}

PLAYER_W3A_FIELD_PREFIX = {
    "acdn": "Cool",
    "aran": "Rng",
    "aare": "Area",
    "adur": "Dur",
    "ahdu": "HeroDur",
    "Hfs1": "DataA",
    "Efk3": "DataC",
}

# 玩家看到的技能组与真正执行伤害的辅助技能并不总是同一个对象 ID。
# 这里仅登记已由同一张地图脚本证实的绑定，数值仍从每个版本脚本实时提取。
SCRIPT_EVIDENCE_LINKS = {
    "Awrg": ("A039",),
    "A0GS": ("A0DQ",),
    "A0AM": ("A0AB", "A0AI"),
}

ATTACK_TYPES = {
    "ATTACK_TYPE_PIERCE": "穿刺伤害",
    "ATTACK_TYPE_MELEE": "物理普通伤害",
    "ATTACK_TYPE_CHAOS": "混乱伤害",
    "ATTACK_TYPE_MAGIC": "魔法伤害",
    "ATTACK_TYPE_HERO": "英雄伤害",
    "ATTACK_TYPE_NORMAL": "普通伤害",
    "ATTACK_TYPE_SIEGE": "攻城伤害",
}

DAMAGE_TYPES = {
    "DAMAGE_TYPE_UNKNOWN": "未知结算",
    "DAMAGE_TYPE_NORMAL": "普通伤害",
    "DAMAGE_TYPE_ENHANCED": "强化伤害",
    "DAMAGE_TYPE_FIRE": "火焰伤害",
    "DAMAGE_TYPE_COLD": "冰冷伤害",
    "DAMAGE_TYPE_LIGHTNING": "闪电伤害",
    "DAMAGE_TYPE_POISON": "毒素伤害",
    "DAMAGE_TYPE_DISEASE": "疾病伤害",
    "DAMAGE_TYPE_DIVINE": "神圣伤害",
    "DAMAGE_TYPE_MAGIC": "魔法伤害",
    "DAMAGE_TYPE_SONIC": "音波伤害",
    "DAMAGE_TYPE_ACID": "酸性伤害",
    "DAMAGE_TYPE_FORCE": "力场伤害",
    "DAMAGE_TYPE_DEATH": "死亡伤害",
    "DAMAGE_TYPE_MIND": "精神伤害",
    "DAMAGE_TYPE_PLANT": "植物伤害",
    "DAMAGE_TYPE_DEFENSIVE": "防御伤害",
    "DAMAGE_TYPE_DEMOLITION": "破坏伤害",
    "DAMAGE_TYPE_SLOW_POISON": "减速毒素伤害",
    "DAMAGE_TYPE_SPIRIT_LINK": "灵魂锁链伤害",
    "DAMAGE_TYPE_SHADOW_STRIKE": "暗影突袭伤害",
    "DAMAGE_TYPE_UNIVERSAL": "通用伤害",
}

TARGET_WORDS = {
    "ground": "地面单位",
    "air": "空中单位",
    "enemies": "敌人",
    "enemy": "敌人",
    "ally": "友军",
    "tree": "树木",
    "structure": "建筑",
}

CHINESE_NUMBERS = (
    "零",
    "一",
    "二",
    "三",
    "四",
    "五",
    "六",
    "七",
    "八",
    "九",
    "十",
    "十一",
    "十二",
    "十三",
    "十四",
    "十五",
    "十六",
    "十七",
    "十八",
    "十九",
    "二十",
)

_ANALYZER = None


def load_map_analyzer():
    global _ANALYZER
    if _ANALYZER is not None:
        return _ANALYZER
    spec = importlib.util.spec_from_file_location("player_module_analyze_w3x", ANALYZER_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError("地图解析器无法加载")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    _ANALYZER = module
    return module


def read_campaign_ability_strings(map_path: Path) -> bytes:
    data = load_map_analyzer().MpqArchive(Path(map_path)).read_file(
        r"Units\CampaignAbilityStrings.txt"
    )
    if data is None:
        raise RuntimeError("当前地图没有读取到技能中文字符串")
    return data


def strip_warcraft_markup(value: Any) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\x00", "").replace("\\n", " ")
    text = re.sub(r"\|[nN]", " ", text)
    text = re.sub(r"\|c[0-9A-Fa-f]{8}", "", text)
    return re.sub(r"\|[rR]", "", text).strip().strip('"')


def clean_player_text(value: Any) -> str:
    text = strip_warcraft_markup(value)
    if not text:
        return ""
    replacements = {
        "未找到游戏内中文技能说明；只确认该技能直接绑定在塔壳/单位技能列表上。": "未找到完整中文技能说明",
        "脚本中命中隐藏技能候选；尚未确认是否为玩家可见技能。": "未找到完整中文技能说明",
        "脚本最大提升到": "最高提升到",
        "ATTACK_TYPE_PIERCE": "穿刺伤害",
        "ATTACK_TYPE_MELEE": "物理普通伤害",
        "ATTACK_TYPE_CHAOS": "混乱伤害",
        "ATTACK_TYPE_MAGIC": "魔法伤害",
        "ATTACK_TYPE_HERO": "英雄伤害",
        "ATTACK_TYPE_NORMAL": "普通伤害",
        "ATTACK_TYPE_SIEGE": "攻城伤害",
        "DAMAGE_TYPE_ENHANCED": "强化伤害",
        "DAMAGE_TYPE_NORMAL": "普通伤害",
        "ENHANCED": "强化伤害",
        "NORMAL": "普通伤害",
        "Max": "上限",
        "MAX": "上限",
        "max": "上限",
        "CD": "冷却",
        "cd": "冷却",
        "AOE": "范围",
        "Buff": "状态",
        "buff": "状态",
        "脚本变量": "地图内部数值",
        "脚本公式": "地图内部计算",
        "脚本函数": "地图内部处理",
        "脚本": "地图内部",
        "需要人工核对": "需要进一步确认",
        "需人工核对": "需要进一步确认",
        "人工核对": "进一步确认",
        "代码": "底层内容",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)
    for old, new in TARGET_WORDS.items():
        text = re.sub(rf"(?i)(?<![A-Za-z]){old}(?![A-Za-z])", new, text)
    text = re.sub(r"(?i)(\d+(?:\.\d+)?)\s*w(?![A-Za-z])", r"\1万", text)
    text = re.sub(
        r"(?<![A-Za-z0-9])(?:[A-Z][A-Za-z0-9]{3}|[Hhnou][A-Za-z0-9]{3})(?![A-Za-z0-9])",
        "",
        text,
    )
    text = re.sub(r"\{[A-Za-z_][^{}]*\}", "", text)
    text = text.replace(">=", "不低于").replace("<=", "不高于")
    text = text.replace("*", "乘").replace("×", "乘")
    text = re.sub(r"(?<=[\u4e00-\u9fff0-9])\s*[xX]\s*(?=[\u4e00-\u9fff0-9])", "倍率", text)
    text = text.replace("相乘乘", "相乘")
    # Preserve unrecognized atoms: deleting identifiers can collapse distinct
    # descriptions/formulas to equal text and manufacture a confirmed change.
    text = re.sub(r"(?i)\bCD\s*(?=\d)", "冷却", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s+([，。；：、）】])", r"\1", text)
    text = re.sub(r"([（【])\s+", r"\1", text)
    text = re.sub(r"[;,]+", "；", text)
    text = re.sub(r"\s*；\s*", "；", text)
    text = re.sub(r"；{2,}", "；", text)
    text = re.sub(r"(?:^|\s)(?:->|=>)(?:\s|$)", " ", text)
    text = text.replace('"', "")
    return text.strip(" ，。；：-—>/")


def parse_ability_texts(
    data: bytes, source_file: str = ""
) -> dict[str, dict[str, Any]]:
    decoded = load_map_analyzer().decode_text(data)
    sections: dict[str, dict[str, str]] = {}
    current = ""
    for line_number, raw_line in enumerate(decoded.splitlines(), start=1):
        line = raw_line.strip()
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            sections.setdefault(current, {})
        elif current and "=" in line:
            key, value = line.split("=", 1)
            field = key.strip().lower()
            sections[current][field] = strip_warcraft_markup(value)
            if source_file:
                sections[current].setdefault("_source_refs", []).append(
                    {
                        "source_file": source_file,
                        "source_line": str(line_number),
                        "raw_field": field,
                        "source_type": "game_text",
                    }
                )
    return sections


def merge_ability_texts(
    current_dir: Path, campaign_data: bytes
) -> dict[str, dict[str, Any]]:
    result: dict[str, dict[str, Any]] = {}

    def merge_fields(ability_id: str, fields: dict[str, Any]) -> None:
        bucket = result.setdefault(ability_id, {})
        for key, value in fields.items():
            if key == "_source_refs":
                refs = bucket.setdefault("_source_refs", [])
                for ref in value:
                    if ref not in refs:
                        refs.append(ref)
            else:
                bucket[key] = value

    for path in sorted((current_dir / "raw").glob("Units__*AbilityStrings.txt")):
        for ability_id, fields in parse_ability_texts(
            path.read_bytes(), path.name
        ).items():
            merge_fields(ability_id, fields)

    text_csv = current_dir / "skill_text_descriptions" / "地图技能文字描述库.csv"
    if text_csv.exists():
        with text_csv.open(encoding="utf-8-sig", newline="") as handle:
            for line_number, row in enumerate(csv.DictReader(handle), start=2):
                ability_id = str(row.get("ability_id", "")).strip()
                field = str(row.get("field", "")).strip().lower()
                text = strip_warcraft_markup(row.get("text", ""))
                if not ability_id or not field or not text:
                    continue
                bucket = result.setdefault(ability_id, {})
                if field in bucket and text not in bucket[field]:
                    bucket[field] = f"{bucket[field]}；{text}"
                else:
                    bucket.setdefault(field, text)
                bucket.setdefault("_source_refs", []).append(
                    {
                        "source_file": str(text_csv.relative_to(current_dir)).replace("\\", "/"),
                        "source_line": str(line_number),
                        "raw_field": field,
                        "source_type": "indexed_game_text",
                    }
                )

    for ability_id, fields in parse_ability_texts(
        campaign_data, "Units__CampaignAbilityStrings.txt"
    ).items():
        merge_fields(ability_id, fields)
    return result


def load_inventory(current_dir: Path) -> dict[str, list[dict[str, Any]]]:
    current_dir = Path(current_dir)
    hero = json.loads(
        (current_dir / "hero_towers" / "hero_towers.json").read_text(encoding="utf-8")
    )
    growth = json.loads(
        (current_dir / "growth_towers" / "growth_towers.json").read_text(
            encoding="utf-8"
        )
    )
    classified_path = current_dir / "classified_towers" / "classified_towers.json"
    classified = json.loads(classified_path.read_text(encoding="utf-8")) if classified_path.exists() else []
    hero = [item for item in hero if item.get("tower_id") not in EXCLUDED_HERO_TOWER_IDS]
    return {
        "hero_towers": hero,
        "growth_towers": growth,
        "classified_towers": classified,
    }


def load_hero_profiles(current_dir: Path) -> dict[str, dict[str, Any]]:
    profiles: dict[str, dict[str, Any]] = {}
    root = current_dir / "hero_skill_text" / "tower_skill_profiles"
    for path in root.glob("*/skill_profile.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        tower_id = str(data.get("tower_id", ""))
        if tower_id and tower_id not in EXCLUDED_HERO_TOWER_IDS:
            profiles[tower_id] = data
    return profiles


def load_player_skill_records(current_dir: Path) -> dict[str, dict[str, Any]]:
    path = current_dir / "player_skill_db" / "hero_tower_player_skill_db.json"
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {
        str(item.get("tower_id")): item
        for item in data.get("towers", [])
        if item.get("tower_id") not in EXCLUDED_HERO_TOWER_IDS
    }


def chinese_ordinal(index: int) -> str:
    if 0 <= index < len(CHINESE_NUMBERS):
        return CHINESE_NUMBERS[index]
    return str(index)


def clean_skill_name(value: Any) -> str:
    text = clean_player_text(value)
    # Name decorations are presentation; value/formula cleaning must preserve
    # unknown atoms. Keep this name-only rule out of clean_player_text.
    text = re.sub(r"[A-Za-z_][A-Za-z0-9_]*", "", text)
    if not text:
        return ""
    text = text.split("；", 1)[0].split(",", 1)[0]
    text = re.sub(r"【.*$", "", text).strip()
    text = re.sub(r"[-—]{2,}需要.*$", "", text).strip()
    text = re.sub(r"[（(]\s*类型\s*[）)]", "", text).strip()
    text = re.sub(r"[（(]\s*[）)]", "", text).strip()
    text = re.sub(r"^[-\s\d]+", "", text)
    return text.strip()


def choose_skill_name(
    ability_texts: dict[str, dict[str, str]],
    trigger_id: str,
    learned_ids: list[str],
    index: int,
) -> str:
    candidates = [trigger_id, *learned_ids]
    for ability_id in candidates:
        fields = ability_texts.get(ability_id, {})
        raw_tip = strip_warcraft_markup(fields.get("tip", ""))
        tip_name = clean_skill_name(raw_tip)
        internal_name = clean_skill_name(fields.get("name", ""))
        state_names = [
            clean_skill_name(item)
            for item in re.split(r"[,\uff0c]", raw_tip)
            if clean_skill_name(item)
        ]
        if (
            len(state_names) > 1
            and internal_name
            and internal_name != UNKNOWN
            and (len(state_names[0]) <= 2 or "切换" in internal_name)
        ):
            return internal_name
        if tip_name == "\u836f\u6c34\u53f7":
            description = clean_player_text(fields.get("ubertip", ""))
            match = re.search(
                "\u7b2c\u4e00\u91ca\u653e[\uff1a:]\\s*([^\uff1b\uff0c\u3002\\s]+?\u4f24\u5bb3)",
                description,
            )
            if match:
                return f"\u836f\u6c34\uff08{match.group(1)}\uff09"
        for name in (tip_name, internal_name):
            if name and name != UNKNOWN:
                return name
    return f"未找到技能名称（第{chinese_ordinal(index)}项）"


def same_display_skill_name(left: str, right: str) -> bool:
    def normalized(value: str) -> str:
        text = re.sub(r"\.\d+$", "", value.strip())
        text = re.sub(r"[\[（]等级\s*\d+[\]）]$", "", text).strip()
        return text

    return normalized(left) == normalized(right)


def related_skill_names(
    ability_texts: dict[str, dict[str, str]], primary_name: str, ability_ids: list[str]
) -> list[str]:
    result: list[str] = []
    for ability_id in ability_ids:
        fields = ability_texts.get(ability_id, {})
        name = clean_skill_name(fields.get("tip") or fields.get("name") or "")
        if (
            name
            and name != UNKNOWN
            and not same_display_skill_name(name, primary_name)
            and name not in result
        ):
            result.append(name)
    return result


def unique_texts(values: list[Any]) -> list[str]:
    result: list[str] = []
    for value in values:
        text = clean_player_text(value)
        if text and text != UNKNOWN and text not in result:
            result.append(text)
    return result


def growth_tower_display_name(value: Any) -> str:
    text = clean_player_text(value)
    return re.sub(r"\s*(?:1\s*级|一级)$", "", text).strip()


def growth_skill_display_name(value: Any) -> str:
    text = clean_skill_name(value)
    text = re.sub(r"\s*\[(?:提升需要|升级魔法)[^\]]*\]\s*$", "", text)
    text = re.sub(r"\s*[-—]+\s*成长需要.*$", "", text)
    text = re.sub(r"\s*(?:-\s*)?\[\s*等级\s*(?:0|1)\s*\]\s*", "", text)
    text = re.sub(r"\s*[（(]\s*等级\s*(?:0|1)\s*[）)]\s*", "", text)
    text = re.sub(r"\s*[-—]+\s*等级\s*(?:0|1)\b\s*", "", text)
    text = re.sub(r"^切换五行[（(][金木水火土][）)]$", "切换五行", text)
    return text.strip(" -—")


def _description_has_effect(value: str) -> bool:
    return bool(
        re.search(
            r"\d|增加|减少|造成|受到|攻击|召唤|获得|消耗|冷却|范围|持续|"
            r"提升|降低|禁锢|减速|加速|护甲|生命|魔法",
            value,
        )
    )


def _strip_description_name_prefix(value: str) -> str:
    parts = [part.strip() for part in value.split("；") if part.strip()]
    while len(parts) > 1 and not _description_has_effect(parts[0]):
        parts.pop(0)
    return "；".join(parts)


def _five_element_activation_lines(value: str) -> list[str]:
    marker = re.search(r"激活技能列表[：:]", value)
    if not marker:
        return []
    mapping = value[marker.end():]
    matches = list(re.finditer(r"([金木水火土])[：:]", mapping))
    if {match.group(1) for match in matches} != set("金木水火土"):
        return []
    lines: list[str] = []
    prefix = value[:marker.start()].strip(" ]；：")
    if prefix:
        lines.append(prefix)
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(mapping)
        detail = mapping[match.end():end].strip(" ；：")
        detail = detail.replace("五 行 塔", "五行塔")
        detail = re.sub(r"\s*-{2,}\s*", " → ", detail)
        if detail:
            lines.append(f"{match.group(1)}｜{detail}")
    return lines


def concise_description_lines(values: list[Any]) -> list[str]:
    """生成玩家默认看到的短说明，完整原文仍保存在 descriptions。"""

    cleaned: list[str] = []
    for value in values:
        text = _strip_description_name_prefix(clean_player_text(value).replace("|", "；"))
        if not text or not _description_has_effect(text):
            continue
        if text not in cleaned:
            cleaned.append(text)

    deduplicated: list[str] = []
    for text in sorted(cleaned, key=len):
        if any(text in existing or existing in text for existing in deduplicated):
            replacement = next(
                (existing for existing in deduplicated if existing in text), None
            )
            if replacement is not None:
                continue
        deduplicated.append(text)

    lines: list[str] = []
    for text in deduplicated:
        activation_lines = _five_element_activation_lines(text)
        if activation_lines:
            lines.extend(activation_lines)
            continue
        mode_parts = re.split(
            r"(?=\[魔法值[^\]]+\]\s*当前可激活[（(])", text
        )
        if len(mode_parts) > 1:
            upgrade = re.search(r"\[魔法值\s*([^+\]]+)\+木材\s*([^\]]+)会自动升级", text)
            if upgrade:
                lines.append(
                    f"升级：{upgrade.group(1).strip()}魔法 + {upgrade.group(2).strip()}木材"
                )
            for part in mode_parts:
                if not part.strip():
                    continue
                mode = re.search(r"当前可激活[（(]([^）)]+)[）)]", part)
                if not mode:
                    continue
                detail = re.sub(r"^\[魔法值[^\]]+\]\s*", "", part).strip()
                detail = re.sub(r"^当前可激活[（(][^）)]+[）)]\s*", "", detail)
                detail = re.sub(r"^[（(]使用[^）)]+[）)]\s*", "", detail)
                element = mode.group(1).strip()
                effects = [
                    re.sub(r"^\d+\.\s*", "", effect).strip(" ：；")
                    for effect in re.split(r"(?:^|\s)(?=\d+\.)", detail)
                    if effect.strip()
                ]
                lines.extend(
                    f"{element}｜{effect}"
                    for effect in effects
                    if effect
                )
            continue

        if len(text) <= 260:
            lines.append(text)
            continue
        parts = [part.strip() for part in re.split(r"[；。]", text) if part.strip()]
        lines.extend(parts[:6] or [text])

    unique_lines = list(dict.fromkeys(lines))
    element_lines = [
        line for line in unique_lines if re.match(r"^[金木水火土]｜", line)
    ]
    if {line[0] for line in element_lines} == set("金木水火土"):
        return unique_lines[:16]
    return unique_lines[:8]


def _ability_slots(value: Any) -> list[str]:
    text = str(value or "").strip()
    if not text:
        return []
    separator = r'"\s*,\s*"' if re.search(r'"\s*,\s*"', text) else r"\s*,\s*"
    return [
        strip_warcraft_markup(part.strip('"'))
        for part in re.split(separator, text)
    ]


def _mixed_quoted_ability_slots(value: Any) -> list[str]:
    text = str(value or "").strip()
    if not text:
        return []
    try:
        parts = next(csv.reader([text], skipinitialspace=True))
    except csv.Error:
        parts = re.split(r"\s*,\s*", text)
    return [strip_warcraft_markup(part) for part in parts]


def _ability_variants(value: Any) -> list[str]:
    return [part for part in _ability_slots(value) if part]


def _ability_level_label(value: str) -> str:
    match = re.search(r"等级\s*(\d+)", value)
    if match:
        return f"{int(match.group(1))}级"
    if re.search(
        r"等级\s*(?:Max|MAX|max|上限|最高)|最高等级|[\[（(]\s*(?:Max|MAX|max)\s*[\]）)]|(?:^|[\-—])\s*(?:Max|MAX|max)\s*$",
        value,
    ):
        return "满级"
    return ""


def _skill_level_record(
    *,
    key: str,
    label: str,
    description: str,
    name: str,
) -> dict[str, Any]:
    record = make_skill_record(
        skill_key=key,
        name=name,
        descriptions=unique_texts([description]),
        effect="按游戏内说明执行" if description else "",
        damage_rows=[],
        cooldown="",
        range_text="",
    )
    record["level_key"] = key
    record["level_label"] = label
    return record


def ability_level_records(
    ability_id: str,
    fields: dict[str, Any],
    fallback_name: str,
    *,
    mixed_quoted_slots: bool = False,
) -> list[dict[str, Any]]:
    slot_reader = _mixed_quoted_ability_slots if mixed_quoted_slots else _ability_slots
    tips = slot_reader(fields.get("tip", ""))
    descriptions = slot_reader(
        fields.get("ubertip", "") or fields.get("description", "")
    )
    if not tips or not descriptions:
        return []
    labels = [_ability_level_label(tip) for tip in tips]
    if not any(labels):
        return []
    records: list[dict[str, Any]] = []
    seen_labels: dict[str, int] = {}
    for index, (tip, description, label) in enumerate(
        zip(tips, descriptions, labels), start=1
    ):
        if not description:
            continue
        if not label:
            if re.search(r"关闭|未激活|禁用", tip):
                continue
            label = "初始" if index == 1 and "1级" in labels[1:] else f"{index}级"
        seen_labels[label] = seen_labels.get(label, 0) + 1
        suffix = f"_{seen_labels[label]}" if seen_labels[label] > 1 else ""
        records.append(
            _skill_level_record(
                key=f"{ability_id}:{label}{suffix}",
                label=label,
                description=description,
                name=growth_skill_display_name(tip) or fallback_name,
            )
        )
        records[-1]["source_binding"] = {"abilityId": ability_id, "level": index, "field": f"Cool{index}"}
    return records


FIVE_ELEMENT_BRANCH_ORDER = {
    "金": ["攻击光环", "强化五行"],
    "木": ["强化五行", "减速光环"],
    "水": ["减速光环", "加速光环"],
    "火": ["加速光环", "减防光环"],
    "土": ["减防光环", "攻击光环"],
}


def five_element_branch_records(
    ability_texts: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for ability_id, fields in ability_texts.items():
        source_name = strip_warcraft_markup(fields.get("name", "")).lstrip("= ").strip()
        aura_match = re.fullmatch(
            r"(减速光环|攻击光环|减防光环|速度光环)[·*乘]?([金木水火土])",
            source_name,
        )
        enhanced_match = re.fullmatch(r"强化五行[·*乘]?([金木水火土])", source_name)
        if aura_match:
            source_branch, element = aura_match.groups()
            branch_name = "加速光环" if source_branch == "速度光环" else source_branch
        elif enhanced_match:
            element = enhanced_match.group(1)
            branch_name = "强化五行"
        else:
            continue
        levels = ability_level_records(
            ability_id,
            fields,
            branch_name,
            mixed_quoted_slots=True,
        )
        if not levels:
            continue
        records.append(
            {
                "ability_id": ability_id,
                "element": element,
                "name": branch_name,
                "_levels": levels,
            }
        )

    def branch_order(item: dict[str, Any]) -> tuple[int, int, str]:
        element = str(item["element"])
        element_index = list(FIVE_ELEMENT_BRANCH_ORDER).index(element)
        expected = FIVE_ELEMENT_BRANCH_ORDER[element]
        name = str(item["name"])
        branch_index = expected.index(name) if name in expected else len(expected)
        return element_index, branch_index, str(item["ability_id"])

    return sorted(records, key=branch_order)


def split_arguments(value: str) -> list[str]:
    result: list[str] = []
    current: list[str] = []
    depth = 0
    for char in value:
        if char == "(":
            depth += 1
        elif char == ")":
            depth = max(0, depth - 1)
        if char == "," and depth == 0:
            result.append("".join(current).strip())
            current = []
        else:
            current.append(char)
    if current:
        result.append("".join(current).strip())
    return result


_FORMULA_CONSTANT_ARRAYS: dict[str, str] = {}


def humanize_formula(value: Any) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    text = re.sub(r"(?<=\d)\.(?=\D|$)", "", text)
    text = re.sub(r"(?<!\d)\.(\d+)", r"0.\1", text)
    if not re.search(r"[A-Za-z_]", text):
        return clean_player_text(text)

    compact = re.sub(r"\s+", "", text)
    accumulated_match = re.search(
        r"I2R\([A-Za-z_]\w*\+GetHeroStatBJ\(bj_HEROSTAT_AGI,[^,]+,false\)"
        r"\*([0-9.]+)\)\*([0-9.]+)",
        compact,
    )
    if accumulated_match:
        agility_factor = _plain_number(accumulated_match.group(1))
        total_factor = _plain_number(accumulated_match.group(2))
        return f"（累计攻击值加敏捷乘{agility_factor}）乘{total_factor}"

    leaderboard_match = re.search(
        r"\((\d+)-LeaderboardGetPlayerIndexBJ\(.*?\)\)\*([0-9.]+)"
        r"\+\(GetUnitAbilityLevelSwapped\(.*?\)-(\d+)\)\*([0-9.]+)",
        compact,
    )
    if leaderboard_match:
        return (
            f"（{leaderboard_match.group(1)}减排行榜名次）乘"
            f"{_plain_number(leaderboard_match.group(2))}加（火焰强化等级减"
            f"{leaderboard_match.group(3)}）乘{_plain_number(leaderboard_match.group(4))}"
        )

    def replace_balanced_call(source: str, name: str, replacement: str) -> str:
        marker = f"{name}("
        while marker in source:
            start = source.find(marker)
            open_index = start + len(name)
            depth = 0
            end = -1
            for index in range(open_index, len(source)):
                if source[index] == "(":
                    depth += 1
                elif source[index] == ")":
                    depth -= 1
                    if depth == 0:
                        end = index
                        break
            if end < 0:
                break
            rendered = replacement(source[open_index + 1:end]) if callable(replacement) else replacement
            source = source[:start] + rendered + source[end + 1 :]
        return source

    text = replace_balanced_call(text, "GetUnitAbilityLevelSwapped", "技能等级")
    text = replace_balanced_call(text, "LeaderboardGetPlayerIndexBJ", "排行榜名次")
    text = re.sub(r"\b([A-Za-z_]\w*)\[[^\]]+\]", lambda match: _FORMULA_CONSTANT_ARRAYS.get(match.group(1), "玩家系数"), text)
    replacements = {
        "bj_HEROSTAT_STR": "力量",
        "bj_HEROSTAT_AGI": "敏捷",
        "bj_HEROSTAT_INT": "智力",
        "UNIT_STATE_MANA": "当前魔法值",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)
    for stat in ("力量", "敏捷", "智力"):
        marker = f"GetHeroStatBJ({stat},"
        while marker in text:
            start = text.index(marker)
            args = _balanced_call_arguments(text[start:], "GetHeroStatBJ")
            if not args:
                break
            parts = split_arguments(args)
            label = ("基础" if parts[-1].strip() == "false" else "总") + stat
            text = text[:start] + label + text[start + len("GetHeroStatBJ(") + len(args) + 1:]
    text = replace_balanced_call(text, "GetHeroLevel", "英雄等级")
    for function, stat in (("GetHeroStr", "力量"), ("GetHeroAgi", "敏捷"), ("GetHeroInt", "智力")):
        text = replace_balanced_call(text, function, lambda args, stat=stat: ("基础" if split_arguments(args)[-1].strip() == "false" else "总") + stat)
    text = re.sub(r"GetUnitAbilityLevelSwapped\([^\n]*?\)", "技能等级", text)
    while "GetUnitStateSwap(当前魔法值," in text:
        start = text.index("GetUnitStateSwap(当前魔法值,")
        args = _balanced_call_arguments(text[start:], "GetUnitStateSwap")
        if not args:
            break
        text = text[:start] + "当前魔法值" + text[start + len("GetUnitStateSwap(") + len(args) + 1:]
    for state, label in (("UNIT_STATE_LIFE", "当前生命值"), ("UNIT_STATE_MAX_LIFE", "最大生命值"), ("UNIT_STATE_MAX_MANA", "最大魔法值")):
        while f"GetUnitStateSwap({state}," in text:
            start = text.index(f"GetUnitStateSwap({state},")
            args = _balanced_call_arguments(text[start:], "GetUnitStateSwap")
            if not args:
                break
            target = split_arguments(args)[-1]
            subject = "目标" if target in {"GetAttackedUnitBJ()", "GetSpellTargetUnit()", "GetEnumUnit()"} else "单位"
            text = text[:start] + subject + label + text[start + len("GetUnitStateSwap(") + len(args) + 1:]
    for function, label in (("GetRandomInt", "随机整数"), ("GetRandomReal", "随机实数")):
        text = replace_balanced_call(text, function, lambda args, label=label: label + "（" + "至".join(humanize_formula(arg) for arg in split_arguments(args)) + "）")
    text = replace_balanced_call(text, "I2R", lambda args: f"（{args}）")
    text = replace_balanced_call(text, "R2I", lambda args: f"向零取整（{args}）")
    if re.search(r"[A-Za-z_]", text):
        return "实际伤害由地图运行时数值决定，当前没有完整中文公式"
    text = text.replace("*", "乘").replace("/", "除以")
    text = text.replace("+", "加").replace("-", "减")
    text = text.replace("(", "（").replace(")", "）")
    for _ in range(4):
        normalized = re.sub(r"（\s*（([^（）]+)）\s*）", r"（\1）", text)
        normalized = re.sub(
            r"（\s*(技能等级|英雄等级|基础力量|基础敏捷|基础智力|总力量|总敏捷|总智力|当前魔法值|\d+(?:\.\d+)?)\s*）",
            r"\1",
            normalized,
        )
        if normalized == text:
            break
        text = normalized
    return clean_player_text(text)


def parse_damage_rows(skill: dict[str, Any]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    seen: set[tuple[str, str, str, str]] = set()
    for ref in skill.get("script_evidence_refs") or []:
        code = str(ref.get("code", ""))
        match = re.search(r"UnitDamage(TargetBJ|PointLoc)\((.*)\)", code)
        if not match:
            continue
        args = split_arguments(match.group(2))
        if match.group(1) == "TargetBJ" and len(args) >= 5:
            amount, attack_type, damage_type, area = args[2], args[3], args[4], ""
        elif match.group(1) == "PointLoc" and len(args) >= 7:
            amount, attack_type, damage_type, area = args[4], args[5], args[6], args[2]
        else:
            continue
        formula = humanize_formula(amount)
        attack = ATTACK_TYPES.get(attack_type, clean_player_text(attack_type))
        damage = DAMAGE_TYPES.get(damage_type, clean_player_text(damage_type))
        range_text = humanize_formula(area) if area else ""
        marker = (formula, attack, damage, range_text)
        if marker in seen:
            continue
        seen.add(marker)
        rows.append(
            {
                "formula": formula or UNKNOWN,
                "attack_type": attack or UNKNOWN,
                "damage_type": damage or UNKNOWN,
                "range": range_text,
            }
        )
    return rows


def normalize_level_values(value: Any, unit: str = "秒") -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    parts: list[str] = []
    for item in re.split(r"[；;]", text):
        match = re.fullmatch(
            r"(?:[A-Za-z]+)?(\d+)\s*[:=]\s*([0-9.]+)", item.strip()
        )
        if not match:
            match = re.fullmatch(
                r"(?:[A-Za-z]+)?\[(\d+)\]\s*=\s*([0-9.]+)", item.strip()
            )
        if match:
            level = chinese_ordinal(int(match.group(1)))
            number = match.group(2).removesuffix(".0")
            parts.append(f"{level}级 {number}{unit}")
        else:
            cleaned = clean_player_text(item).lstrip("=").strip()
            if cleaned:
                parts.append(cleaned)
    return "；".join(parts)


def extract_probability(text: str) -> str:
    values: list[str] = []
    patterns = (
        r"(\d+(?:\.\d+)?(?:\s*[-至]\s*\d+(?:\.\d+)?)?%)\s*(?:的)?(?:几率|概率|机会)",
        r"(?:暴击率|触发率|几率|概率)\s*(?:为|增加|提高|达到|：)\s*(\d+(?:\.\d+)?%)",
        r"(?:技能)?每级(?:增加|提高|提升)?\s*(\d+(?:\.\d+)?%)",
        r"(\d+(?:\.\d+)?%)\s*的?(?:\d+倍|翻倍)?(?:几率|概率)",
    )
    for pattern in patterns:
        for match in re.finditer(pattern, text):
            value = re.sub(r"\s+", "", match.group(1)).replace("-", "至")
            if value not in values:
                values.append(value)
    return "、".join(values)


def infer_trigger(text: str) -> str:
    for phrase in (
        "攻击时触发",
        "每次攻击",
        "攻击敌人时",
        "施放技能时触发",
        "释放技能时",
        "建造时",
        "杀死敌人时",
        "杀死敌人后",
        "主动使用",
    ):
        if phrase in text:
            return phrase
    condition = re.search(r"只有在([^。；]+)可触发", text)
    if condition:
        return f"只有在{condition.group(1).strip()}可触发"
    attack_count = re.search(r"(每攻击\s*[0-9.]+\s*次)", text)
    if attack_count:
        return re.sub(r"\s+", "", attack_count.group(1))
    attack_after = re.search(r"(攻击\s*[0-9.]+\s*次)(?:时|后|的时候)", text)
    if attack_after:
        return re.sub(r"\s+", "", attack_after.group(1)) + "后"
    interval = re.search(r"(每(?:间隔|隔)?\s*[0-9.]+\s*秒)", text)
    if interval:
        return re.sub(r"\s+", "", interval.group(1))
    for pattern, label in (
        (r"每次攻击|每攻击\s*\d+\s*次", "每次攻击或达到说明中的攻击次数时"),
        (r"攻击时|攻击敌人时", "攻击时"),
        (r"受到[^。；]{0,12}(?:攻击|伤害)时", "受到攻击或伤害时"),
        (r"(?:杀死敌人|击杀敌人)(?:时|后)", "杀死敌人后"),
        (r"死亡时", "死亡时"),
        (r"生命[^。；]{0,12}(?:低于|少于)", "生命值达到说明条件时"),
    ):
        if re.search(pattern, text):
            return label
    if "攻击" in text and ("几率" in text or "概率" in text or "每次" in text):
        return "攻击时"
    if "施放" in text or "释放" in text or "使用" in text:
        return "主动施放"
    if "建造后随机" in text:
        return "建造时随机获得"
    if "学习后" in text:
        return "学习时生效"
    return ""


def infer_damage_types(text: str, damage_rows: list[dict[str, str]]) -> str:
    values: list[str] = []
    for row in damage_rows:
        for key in ("attack_type", "damage_type"):
            value = row.get(key, "")
            if value and value != UNKNOWN and value not in values:
                values.append(value)
    for name in (
        "穿刺伤害",
        "混乱伤害",
        "魔法伤害",
        "英雄伤害",
        "攻城伤害",
        "物理普通伤害",
        "普通伤害",
        "通用伤害",
    ):
        if name in text and name not in values:
            values.append(name)
    if "普通攻击" in text and "普通伤害" not in values:
        values.append("普通伤害")
    for keyword, name in (
        ("穿刺", "穿刺伤害"),
        ("混乱", "混乱伤害"),
        ("魔法", "魔法伤害"),
        ("英雄", "英雄伤害"),
        ("攻城", "攻城伤害"),
        ("物理", "物理伤害"),
    ):
        if re.search(rf"{keyword}(?:普通|通用|强化|无视护甲)*伤害", text) and name not in values:
            values.append(name)
        if re.search(rf"{keyword}攻击", text) and name not in values:
            values.append(name)
    if "伤害类型随机" in text and "随机伤害类型" not in values:
        values.append("随机伤害类型")
    if "无视护甲" in text and "无视护甲" not in values:
        values.append("无视护甲")
    return "、".join(values)


def ability_descriptions(
    ability_texts: dict[str, dict[str, str]], ability_ids: list[str]
) -> list[str]:
    values: list[Any] = []
    for ability_id in ability_ids:
        fields = ability_texts.get(ability_id, {})
        for raw_value in (fields.get("ubertip", ""), fields.get("description", "")):
            if not raw_value:
                continue
            variants = re.split(r'"\s*,\s*"', str(raw_value).strip('"'))
            values.extend(variants)
    return unique_texts(values)


def extract_cooldown(text: str) -> str:
    values: list[str] = []
    normalized_text = re.sub(r"(?i)CD", "冷却", text)
    for match in re.finditer(
        r"冷却(?:时间)?\s*(?:为|[:：])?\s*([0-9.]+(?:\s*[-至]\s*[0-9.]+)?)\s*(?:秒|[sS])",
        normalized_text,
    ):
        value = re.sub(r"\s+", "", match.group(1)).replace("-", "至") + "秒"
        if value not in values:
            values.append(value)
    return "、".join(values)


def extract_ranges(text: str) -> str:
    values: list[str] = []
    for match in re.finditer(r"([0-9]+(?:\.[0-9]+)?)\s*(?:攻击)?范围", text):
        value = match.group(1).removesuffix(".0")
        if value not in values:
            values.append(value)
    for match in re.finditer(
        r"(?:范围|半径|距离)(?:为|[:：])?\s*([0-9]+(?:\.[0-9]+)?)", text
    ):
        # “造成范围7000点伤害”中的 7000 是伤害值，不是作用半径。
        # 游戏文本经常省略“伤害”前的停顿，不能把等级伤害序列写进范围字段。
        if re.match(r"\s*点[^。；]{0,12}伤害", text[match.end() :]):
            continue
        value = match.group(1).removesuffix(".0")
        if value not in values:
            values.append(value)
    return "、".join(values)


def damage_rows_from_descriptions(descriptions: list[str]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    seen: set[str] = set()
    for description in descriptions:
        for sentence in re.split(r"[。；]", description):
            sentence = sentence.strip()
            is_damage_value = (
                "造成" in sentence
                or "伤害值" in sentence
                or "附加" in sentence
                or bool(re.search(r"\d[^。；]{0,30}伤害", sentence))
            )
            if "伤害" not in sentence or not is_damage_value or sentence in seen:
                continue
            seen.add(sentence)
            rows.append({"formula": sentence, "text_only": "是"})
    return rows


def profile_ability_fields(profile: dict[str, Any], ability_id: str) -> dict[str, Any]:
    for key in ("child_abilities", "learned_abilities", "supplemental_abilities"):
        for item in profile.get(key) or []:
            if item.get("ability_id") == ability_id:
                return item.get("raw_fields") or {}
    return {}


def profile_dynamic_descriptions(
    profile: dict[str, Any], ability_ids: list[str]
) -> list[str]:
    wanted = set(ability_ids)
    values: list[str] = []
    for key in ("child_abilities", "learned_abilities", "supplemental_abilities"):
        for item in profile.get(key) or []:
            if item.get("ability_id") not in wanted:
                continue
            for dynamic in item.get("dynamic_descriptions") or []:
                text = str(dynamic.get("text", "")).strip()
                if not text or text.startswith("call ") or text.startswith("set "):
                    continue
                values.append(text)
    return unique_texts(values)


def make_skill_record(
    *,
    skill_key: str,
    name: str,
    descriptions: list[str],
    effect: str,
    damage_rows: list[dict[str, str]],
    cooldown: str,
    range_text: str,
    trigger_hint: str = "",
    related_names: list[str] | None = None,
) -> dict[str, Any]:
    combined = "；".join([*descriptions, effect])
    description_damage = damage_rows_from_descriptions(descriptions)
    if description_damage:
        damage_rows = description_damage
    described_cooldown = extract_cooldown(combined)
    described_range = extract_ranges(combined)
    return {
        "skill_key": skill_key,
        "name": name,
        "related_names": related_names or [],
        "descriptions": descriptions,
        "description": "；".join(descriptions) or UNKNOWN,
        "effect": effect or ("按游戏内说明执行" if descriptions else UNKNOWN),
        "damage_rows": damage_rows,
        "damage_type": infer_damage_types(combined, damage_rows) or UNKNOWN,
        "cooldown": described_cooldown or cooldown or UNKNOWN,
        "range": described_range or range_text or UNKNOWN,
        "probability": extract_probability(combined) or UNKNOWN,
        "trigger": clean_player_text(trigger_hint) or infer_trigger(combined) or UNKNOWN,
    }


def hero_skill_records(
    tower: dict[str, Any],
    profile: dict[str, Any],
    player_record: dict[str, Any],
    ability_texts: dict[str, dict[str, str]],
) -> tuple[list[dict[str, Any]], int]:
    pairs: list[dict[str, Any]] = []
    pair_lookup: dict[str, dict[str, Any]] = {}
    for action in profile.get("learn_actions") or []:
        trigger_id = str(action.get("trigger_ability_id", ""))
        learned_id = str(action.get("learned_ability_id", ""))
        if not trigger_id or trigger_id in BUILDER_CONTROL_ABILITY_IDS:
            continue
        pair = pair_lookup.get(trigger_id)
        if pair is None:
            pair = {"trigger": trigger_id, "learned": []}
            pair_lookup[trigger_id] = pair
            pairs.append(pair)
        if (
            learned_id
            and learned_id not in BUILDER_CONTROL_ABILITY_IDS
            and learned_id not in pair["learned"]
        ):
            pair["learned"].append(learned_id)

    for child_id in profile.get("child_ability_ids") or []:
        child_id = str(child_id)
        if (
            child_id
            and child_id not in BUILDER_CONTROL_ABILITY_IDS
            and child_id not in pair_lookup
        ):
            pair = {"trigger": child_id, "learned": []}
            pair_lookup[child_id] = pair
            pairs.append(pair)

    for ability_id in profile.get("supplemental_ability_ids") or []:
        ability_id = str(ability_id)
        if (
            ability_id
            and ability_id not in BUILDER_CONTROL_ABILITY_IDS
            and ability_id not in pair_lookup
        ):
            pair = {"trigger": ability_id, "learned": []}
            pair_lookup[ability_id] = pair
            pairs.append(pair)

    seen: set[str] = set(pair_lookup)
    for panel in profile.get("skill_panels") or []:
        ability_id = str(panel.get("ability_id", ""))
        if (
            ability_id
            and ability_id not in BUILDER_CONTROL_ABILITY_IDS
            and ability_id not in seen
        ):
            seen.add(ability_id)
            pair_lookup[ability_id] = {"trigger": ability_id, "learned": []}
            pairs.append({"trigger": ability_id, "learned": [], "panel": panel})
    if not pairs:
        for skill in tower.get("skills") or []:
            ability_id = str(skill.get("ability_id", ""))
            if (
                ability_id
                and ability_id not in BUILDER_CONTROL_ABILITY_IDS
                and ability_id not in seen
            ):
                seen.add(ability_id)
                pairs.append({"trigger": ability_id, "learned": [], "source_skill": skill})

    supplemental = {
        str(item.get("trigger_ability_id", "")): item
        for item in player_record.get("skills") or []
    }
    records: list[dict[str, Any]] = []
    for index, pair in enumerate(pairs, start=1):
        trigger_id = pair["trigger"]
        learned_ids = pair["learned"]
        supplemental_skill = supplemental.get(trigger_id, {})
        descriptions = ability_descriptions(ability_texts, [trigger_id, *learned_ids])
        descriptions.extend(
            profile_dynamic_descriptions(profile, [trigger_id, *learned_ids])
        )
        panel = pair.get("panel") or {}
        descriptions.extend(unique_texts([panel.get("summary", "")]))
        descriptions = unique_texts(descriptions)
        effect = "按游戏内说明执行" if descriptions else ""
        if not descriptions:
            effect = "；".join(unique_texts(panel.get("actual_rules") or []))

        damage_rows: list[dict[str, str]] = []
        source_skill = pair.get("source_skill") or {}
        if not descriptions:
            damage_rows = parse_damage_rows(source_skill)

        fields: dict[str, Any] = {}
        for ability_id in [*learned_ids, trigger_id]:
            fields = profile_ability_fields(profile, ability_id)
            if fields:
                break
        cooldown = normalize_level_values(fields.get("Cool1", ""))
        range_text = clean_player_text(fields.get("Area1") or fields.get("Rng1") or "")
        name = choose_skill_name(ability_texts, trigger_id, learned_ids, index)
        records.append(
            make_skill_record(
                skill_key=trigger_id,
                name=name,
                descriptions=descriptions,
                effect=effect,
                damage_rows=damage_rows,
                cooldown=cooldown,
                range_text=range_text,
                trigger_hint=(supplemental_skill.get("key_values") or {}).get("触发", ""),
                related_names=related_skill_names(ability_texts, name, learned_ids),
            )
        )
    return records, len(pairs) - len(records)


def _base_growth_skill_records(
    tower: dict[str, Any], ability_texts: dict[str, dict[str, str]]
) -> tuple[list[dict[str, Any]], int]:
    records: list[dict[str, Any]] = []
    visible_skills = [
        skill
        for skill in tower.get("skills") or []
        if str(skill.get("ability_id", "")) not in BUILDER_CONTROL_ABILITY_IDS
    ]
    for index, skill in enumerate(visible_skills, start=1):
        ability_id = str(skill.get("ability_id", ""))
        fields = ability_texts.get(ability_id, {})
        descriptions = unique_texts(
            [
                fields.get("ubertip", ""),
                skill.get("tooltip", ""),
                skill.get("description", ""),
                *[
                    item.get("text", "")
                    for item in skill.get("dynamic_descriptions") or []
                    if isinstance(item, dict)
                ],
            ]
        )
        has_descriptive_text = bool(descriptions)
        if not descriptions:
            descriptions = unique_texts([fields.get("tip", "")])
        name = clean_skill_name(fields.get("tip") or fields.get("name") or "")
        if not name:
            name = f"未找到技能名称（第{chinese_ordinal(index)}项）"
        damage_rows = parse_damage_rows(skill)
        effect = "按游戏内说明执行" if descriptions else ""
        cooldown = normalize_level_values(skill.get("cooldown", ""))
        area = skill.get("area") or skill.get("range") or ""
        range_text = (
            normalize_level_values(area, "")
            if ":" in str(area) or "=" in str(area)
            else clean_player_text(area)
        )
        # 物编里可能挂着没有玩家说明和可读数值的通用底层能力。
        # 原始绑定仍保留在解析证据中，但不把它伪装成玩家可见技能。
        if not any((has_descriptive_text, damage_rows, cooldown, range_text)):
            continue
        record = make_skill_record(
                skill_key=ability_id,
                name=growth_skill_display_name(name) or name,
                descriptions=descriptions,
                effect=effect,
                damage_rows=damage_rows,
                cooldown=cooldown,
                range_text=range_text,
            )
        record["_levels"] = ability_level_records(ability_id, fields, record["name"])
        records.append(
            record
        )
    return records, 0


def growth_skill_identity(
    ability_id: str, ability_texts: dict[str, dict[str, str]]
) -> str:
    fields = ability_texts.get(ability_id, {})
    value = clean_skill_name(fields.get("name") or fields.get("tip") or ability_id)
    value = re.sub(r"[\[（(]?等级\s*(?:\d+|MAX|Max)[\]）)]?", "", value).strip()
    return value or ability_id


def growth_ability_descriptions(
    ability_texts: dict[str, dict[str, str]], ability_id: str
) -> list[str]:
    descriptions = ability_descriptions(ability_texts, [ability_id])
    if descriptions:
        return descriptions
    fields = ability_texts.get(ability_id, {})
    return unique_texts([fields.get("tip", "")])


def growth_skill_records(
    tower: dict[str, Any],
    ability_texts: dict[str, dict[str, str]],
    max_ability_ids: list[str] | None = None,
) -> tuple[list[dict[str, Any]], int]:
    records, missing = _base_growth_skill_records(tower, ability_texts)
    five_element_branches = five_element_branch_records(ability_texts)
    if five_element_branches:
        five_element_skill = next(
            (
                record
                for record in records
                if "切换五行" in str(record.get("name", ""))
                or all(
                    any(f"{element}｜" in description for description in record.get("descriptions") or [])
                    for element in FIVE_ELEMENT_BRANCH_ORDER
                )
            ),
            None,
        )
        if five_element_skill is not None:
            five_element_skill["_five_element_branches"] = five_element_branches
    source_by_id = {
        str(skill.get("ability_id", "")): skill
        for skill in tower.get("skills") or []
    }
    groups: list[dict[str, Any]] = []
    by_identity: dict[str, dict[str, Any]] = {}
    for record in records:
        ability_id = record["skill_key"]
        group = {"record": record, "ability_ids": [ability_id], "max_only": False}
        groups.append(group)
        by_identity.setdefault(growth_skill_identity(ability_id, ability_texts), group)

    existing_ids = {record["skill_key"] for record in records}
    for ability_id in max_ability_ids or []:
        if ability_id in existing_ids or ability_id in BUILDER_CONTROL_ABILITY_IDS:
            continue
        identity = growth_skill_identity(ability_id, ability_texts)
        group = by_identity.get(identity)
        if group is None:
            fields = ability_texts.get(ability_id, {})
            descriptions = [
                f"满级：{value}"
                for value in growth_ability_descriptions(ability_texts, ability_id)
            ]
            record = make_skill_record(
                skill_key=ability_id,
                name=clean_skill_name(fields.get("tip") or fields.get("name") or "")
                or f"MAX技能（第{chinese_ordinal(len(groups) + 1)}项）",
                descriptions=descriptions,
                effect="按游戏内说明执行" if descriptions else "",
                damage_rows=[],
                cooldown="",
                range_text="",
            )
            record["name"] = growth_skill_display_name(record["name"]) or record["name"]
            record["_levels"] = ability_level_records(
                ability_id, fields, record["name"]
            ) or [
                _skill_level_record(
                    key=f"{ability_id}:满级",
                    label="满级",
                    description=value,
                    name=record["name"],
                )
                for value in growth_ability_descriptions(ability_texts, ability_id)[:1]
            ]
            group = {"record": record, "ability_ids": [ability_id], "max_only": True}
            groups.append(group)
            by_identity[identity] = group
        else:
            record = group["record"]
            group["ability_ids"].append(ability_id)
            if not record.get("_levels"):
                base_description = next(iter(record.get("descriptions") or []), "")
                if base_description:
                    record["_levels"] = [
                        _skill_level_record(
                            key=f"{record['skill_key']}:1级",
                            label="1级",
                            description=base_description,
                            name=record["name"],
                        )
                    ]
            fields = ability_texts.get(ability_id, {})
            max_name = growth_skill_display_name(
                fields.get("tip") or fields.get("name") or record["name"]
            )
            max_levels = ability_level_records(ability_id, fields, max_name)
            if not max_levels:
                max_levels = [
                    _skill_level_record(
                        key=f"{ability_id}:满级",
                        label="满级",
                        description=value,
                        name=max_name or record["name"],
                    )
                    for value in growth_ability_descriptions(ability_texts, ability_id)[:1]
                ]
            record.setdefault("_levels", []).extend(max_levels)
        existing_ids.add(ability_id)

    output: list[dict[str, Any]] = []
    for group in groups:
        record = group["record"]
        ability_ids = group["ability_ids"]
        if len(ability_ids) > 1:
            base_values = [f"1级：{value}" for value in record.get("descriptions") or []]
            max_values = [
                f"满级：{value}"
                for ability_id in ability_ids[1:]
                for value in growth_ability_descriptions(ability_texts, ability_id)
            ]
            record = {
                **record,
                "descriptions": list(dict.fromkeys([*base_values, *max_values])),
            }
        levels = record.get("_levels") or []
        if not levels and len(ability_ids) > 1:
            base_description = next(iter(group["record"].get("descriptions") or []), "")
            if base_description:
                levels.append(
                    _skill_level_record(
                        key=f"{ability_ids[0]}:1级",
                        label="1级",
                        description=base_description,
                        name=record["name"],
                    )
                )
        unique_levels: list[dict[str, Any]] = []
        seen_level_labels: set[str] = set()
        for level in levels:
            label = str(level.get("level_label", ""))
            if not label or label in seen_level_labels:
                continue
            seen_level_labels.add(label)
            unique_levels.append(level)
        record["_levels"] = unique_levels
        record["_ability_ids"] = ability_ids
        output.append(record)
    return output, missing


def tower_stat_lines(tower: dict[str, Any], category: str) -> list[str]:
    stats = tower_stat_record(tower, category)
    return [
        f"- 类型：{stats['type']}",
        f"- 等级：{stats['level']}",
        f"- 建造费用：{stats['cost']}",
        f"- 生命值：{stats['life']}",
        f"- 护甲：{stats['armor']}",
        f"- 基础攻击：{stats['attack']}",
        f"- 攻击类型：{stats['attackType']}",
        f"- 攻击间隔：{stats['attackInterval']}",
        f"- 射程：{stats['range']}",
        f"- 游戏内说明：{stats['description']}",
    ]


def tower_stat_record(
    tower: dict[str, Any],
    category: str,
    unit_catalog: dict[str, Any] | None = None,
) -> dict[str, str]:
    unit = tower.get("unit_data") or {}
    raw = unit.get("raw_fields") or {}
    balance = raw.get("UnitBalance.slk") or {}
    unit_strings = raw.get("UnitStrings") or {}
    attack = clean_player_text(unit.get("attack", "")) or UNKNOWN
    attack = attack.replace("-", " 至 ")
    tower_type = "英雄塔" if category == "hero" else "成长塔"
    cost = clean_player_text(balance.get("goldcost", ""))
    interval = clean_player_text(unit.get("attack_interval", ""))
    if category == "hero" and unit_catalog:
        actual_interval = _hero_primary_attack_interval(
            str(tower.get("tower_id", "")), unit_catalog
        )
        if actual_interval:
            interval = actual_interval
    return {
        "type": tower_type,
        "level": clean_player_text(balance.get("level", "")) or UNKNOWN,
        "cost": f"{cost} 金币" if cost else UNKNOWN,
        "life": clean_player_text(unit.get("life", "")) or UNKNOWN,
        "armor": clean_player_text(unit.get("armor", "")) or UNKNOWN,
        "attack": attack,
        "attackType": clean_player_text(unit.get("attack_type", "")) or UNKNOWN,
        "attackInterval": f"{interval} 秒" if interval else UNKNOWN,
        "range": clean_player_text(unit.get("attack_range", "")) or UNKNOWN,
        "description": clean_player_text(unit_strings.get("Ubertip", "")) or UNKNOWN,
    }


def render_damage(rows: list[dict[str, str]]) -> str:
    if not rows:
        return "未找到可单独确认的实际伤害公式"
    values: list[str] = []
    for row in rows:
        part = row.get("formula") or UNKNOWN
        if row.get("text_only") == "是":
            if part not in values:
                values.append(part)
            continue
        attack = row.get("attack_type") or UNKNOWN
        damage = row.get("damage_type") or UNKNOWN
        part = f"{part}；{attack}；{damage}"
        if row.get("range"):
            part += f"；范围 {row['range']}"
        if part not in values:
            values.append(part)
    return "；".join(values)


def render_compact_damage(rows: list[dict[str, str]]) -> str:
    values: list[str] = []
    for row in rows:
        formula = clean_player_text(row.get("formula", ""))
        for match in re.finditer(r"(?:造成|受到)\s*([^，。；]{1,60}?伤害)", formula):
            value = match.group(1).strip()
            if not re.search(r"\d|力量|敏捷|智力|魔法值|等级|攻击力", value):
                continue
            if value not in values:
                values.append(value)
        for match in re.finditer(
            r"((?:每秒)?(?:再)?伤害\s*\d+(?:\.\d+)?点(?:持续\s*\d+(?:\.\d+)?秒)?)",
            formula,
        ):
            value = re.sub(r"\s+", "", match.group(1))
            if value not in values:
                values.append(value)
    if values:
        return "；".join(values)
    rendered = render_damage(rows)
    return rendered if len(rendered) <= 160 else UNKNOWN


def missing_field_counts(skills: list[dict[str, Any]]) -> dict[str, int]:
    return {
        "name": sum(item["name"].startswith("未找到技能名称") for item in skills),
        "description": sum(not item.get("descriptions") for item in skills),
        "damage": sum(not item.get("damage_rows") for item in skills),
        "damage_type": sum(item.get("damage_type") == UNKNOWN for item in skills),
        "cooldown": sum(item.get("cooldown") == UNKNOWN for item in skills),
        "range": sum(item.get("range") == UNKNOWN for item in skills),
        "probability": sum(item.get("probability") == UNKNOWN for item in skills),
        "trigger": sum(item.get("trigger") == UNKNOWN for item in skills),
    }


def render_tower(
    tower: dict[str, Any],
    category: str,
    skills: list[dict[str, Any]],
    direct_only: bool = False,
) -> str:
    lines = [f"# {tower['tower_name']}", "", "## 塔本体", ""]
    lines.extend(tower_stat_lines(tower, category))
    lines.extend(["", "## 技能", "", f"共整理 {len(skills)} 项技能或关联效果。", ""])
    if direct_only:
        lines.extend(
            [
                "当前地图没有找到能够稳定归到这座塔的完整英雄技能面板。",
                "以下只列已经确认的直接按钮和关联效果，不能根据塔本体说明猜写技能。",
                "",
            ]
        )
    for skill in skills:
        lines.extend([f"### {skill['name']}", ""])
        if skill.get("related_names"):
            lines.append(f"- 关联技能或状态：{'、'.join(skill['related_names'])}")
        descriptions = skill.get("descriptions") or []
        if len(descriptions) <= 1:
            lines.append(f"- 游戏内说明：{descriptions[0] if descriptions else UNKNOWN}")
        else:
            lines.append("- 游戏内说明：")
            lines.extend(f"  - {item}" for item in descriptions)
        if skill.get("detail_rows"):
            lines.append("- 地图实际数据：")
            lines.extend(
                f"  - {item['label']}：{item['value']}"
                for item in skill["detail_rows"]
            )
        lines.extend(
            [
                f"- 实际效果：{skill['effect']}",
                f"- 实际伤害：{render_damage(skill['damage_rows'])}",
                f"- 伤害类型：{skill['damage_type']}",
                f"- 冷却：{skill['cooldown']}",
                f"- 范围：{skill['range']}",
                f"- 概率：{skill['probability']}",
                f"- 触发条件：{skill['trigger']}",
                "",
            ]
        )
    if not skills:
        lines.extend(["当前地图未找到可单独列出的技能。", ""])
    missing = missing_field_counts(skills)
    missing_labels = {
        "name": "技能名称",
        "description": "游戏内说明",
        "damage": "实际伤害",
        "damage_type": "伤害类型",
        "cooldown": "冷却",
        "range": "范围",
        "probability": "概率",
        "trigger": "触发条件",
    }
    unresolved = [
        f"- {missing_labels[key]}：{count} 项未找到"
        for key, count in missing.items()
        if count
    ]
    if unresolved:
        lines.extend(["## 当前地图没有写明的内容", "", *unresolved, ""])
    return "\n".join(lines).rstrip() + "\n"


def write_index(path: Path, title: str, towers: list[dict[str, Any]]) -> None:
    lines = [f"# {title}", "", f"共 {len(towers)} 座。", ""]
    lines.extend(f"- {item['tower_name']}" for item in towers)
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def audit_skill_names(skills: list[dict[str, Any]]) -> str:
    values: list[str] = []
    for skill in skills:
        value = skill["name"]
        if skill.get("related_names"):
            value += f"（关联：{'、'.join(skill['related_names'])}）"
        values.append(value)
    return "、".join(values) or UNKNOWN


def structured_skill_level(level: dict[str, Any]) -> dict[str, Any]:
    descriptions = level.get("descriptions") or []
    return {
        "key": level.get("level_key") or level.get("skill_key") or "",
        "source_binding": level.get("source_binding") or {},
        "label": level.get("level_label") or "当前",
        "summary_lines": concise_description_lines(descriptions),
        "descriptions": descriptions,
        "effect": level["effect"],
        "damage": render_compact_damage(level.get("damage_rows") or []),
        "damage_type": level["damage_type"],
        "cooldown": level["cooldown"],
        "range": level["range"],
        "probability": level["probability"],
        "trigger": level["trigger"],
    }


def structured_skill(skill: dict[str, Any]) -> dict[str, Any]:
    result = {
        "skill_key": skill["skill_key"],
        "name": skill["name"],
        "related_names": skill.get("related_names") or [],
        "summary_lines": concise_description_lines(skill.get("descriptions") or []),
        "descriptions": skill.get("descriptions") or [],
        "effect": skill["effect"],
        "damage": render_damage(skill.get("damage_rows") or []),
        "damage_type": skill["damage_type"],
        "cooldown": skill["cooldown"],
        "range": skill["range"],
        "probability": skill["probability"],
        "trigger": skill["trigger"],
        "levels": [
            structured_skill_level(level) for level in skill.get("_levels") or []
        ],
    }
    if skill.get("detail_rows"):
        result["detail_rows"] = skill["detail_rows"]
    if skill.get("_five_element_branches"):
        result["five_element_branches"] = [
            {
                "element": branch["element"],
                "name": branch["name"],
                "levels": [
                    structured_skill_level(level) for level in branch.get("_levels") or []
                ],
            }
            for branch in skill["_five_element_branches"]
        ]
    if skill.get("comparison_detail_fields"):
        result["comparison_detail_fields"] = skill["comparison_detail_fields"]
    if skill.get("comparison_detail_prefix"):
        result["comparison_detail_prefix"] = skill["comparison_detail_prefix"]
    return result


def structured_tower(
    tower: dict[str, Any],
    category: str,
    skills: list[dict[str, Any]],
    direct_only: bool,
    unit_catalog: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "tower_id": str(tower.get("tower_id", "")),
        "tower_name": (
            tower["tower_name"]
            if category == "hero"
            else growth_tower_display_name(tower["tower_name"])
        ),
        "tower_type": "英雄塔" if category == "hero" else "成长塔",
        "direct_only": direct_only,
        "direct_only_note": (
            "当前地图没有找到能够稳定归到这座塔的完整英雄技能面板。"
            if direct_only
            else ""
        ),
        "stats": tower_stat_record(tower, category, unit_catalog),
        "skills": [structured_skill(skill) for skill in skills],
    }


def _actual_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return str(value).replace("\x00", "").strip()


def _script_fingerprint(source_items: list[dict[str, Any]]) -> str:
    lines: list[str] = []
    for source in source_items:
        for ref in source.get("script_evidence_refs") or []:
            code = str(ref.get("code", "")).strip()
            if not code:
                continue
            code = re.sub(r"\s+", " ", code)
            code = re.sub(
                r"\b(?!true\b|false\b|null\b)[A-Za-z][A-Za-z0-9_]{0,2}\b",
                "_",
                code,
            )
            if code not in lines:
                lines.append(code)
    if not lines:
        return ""
    return hashlib.sha256("\n".join(sorted(lines)).encode("utf-8")).hexdigest()


def _rawcode_from_jass_literal(value: str) -> str:
    hex_text = value.strip().removeprefix("$")
    if len(hex_text) != 8:
        return ""
    try:
        return int(hex_text, 16).to_bytes(4, "big").decode("latin1")
    except (ValueError, UnicodeDecodeError):
        return ""


def _jass_functions(script_text: str) -> dict[str, dict[str, Any]]:
    functions: dict[str, dict[str, Any]] = {}
    current: dict[str, Any] | None = None
    for line_number, line in enumerate(script_text.splitlines(), start=1):
        match = re.match(r"\s*function\s+([A-Za-z0-9_]+)\s+takes\b", line)
        if match:
            current = {"name": match.group(1), "lines": []}
        if current is not None:
            current["lines"].append({"line": line_number, "text": line})
        if current is not None and line.strip() == "endfunction":
            functions[current["name"]] = current
            current = None
    return functions


def _jass_unit_parameters(function: dict[str, Any]) -> list[str]:
    lines = function.get("lines") or []
    if not lines:
        return []
    header = str(lines[0].get("text", ""))
    takes = re.search(r"\btakes\s+(.+?)\s+returns\b", header)
    if not takes:
        return []
    return re.findall(r"(?:^|,)\s*unit\s+([A-Za-z_]\w*)", takes.group(1))


def _script_target_rules(
    functions: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Resolve target filters that are provably tied to an ability.

    Optimised maps often leave the object-data target field blank and enforce
    the real target set in a small boolean helper.  We only accept a rule when
    a two-unit execution function both reads an ability from one parameter and
    validates the other parameter with a fully understood predicate.  This
    avoids guessing from tooltip prose or from an unrelated event condition.
    """

    def single_return(function: dict[str, Any]) -> tuple[str, int] | None:
        returns = [
            row
            for row in function.get("lines") or []
            if str(row.get("text", "")).strip().startswith("return ")
        ]
        if len(returns) != 1:
            return None
        row = returns[0]
        return str(row.get("text", "")).strip()[len("return ") :], int(row["line"])

    def is_exact_conjunction(expression: str, patterns: list[str]) -> bool:
        remainder = expression
        for pattern in patterns:
            remainder, count = re.subn(pattern, "", remainder, count=1)
            if count != 1:
                return False
        remainder = re.sub(r"\band\b|[()\s]", "", remainder)
        return not remainder

    alive_predicates: dict[str, list[int]] = {}
    for name, function in functions.items():
        params = _jass_unit_parameters(function)
        if len(params) != 1:
            continue
        unit = params[0]
        returned = single_return(function)
        if not returned:
            continue
        expression, source_line = returned
        if is_exact_conjunction(
            expression,
            [
                rf"\b{re.escape(unit)}\s*!=\s*null\b",
                rf"GetUnitTypeId\(\s*{re.escape(unit)}\s*\)\s*!=\s*0\b",
                rf"GetUnitState\(\s*{re.escape(unit)}\s*,\s*UNIT_STATE_LIFE\s*\)\s*>\s*[0-9.]+",
            ],
        ):
            alive_predicates[name] = [source_line]

    target_predicates: dict[str, dict[str, Any]] = {}
    for name, function in functions.items():
        params = _jass_unit_parameters(function)
        if len(params) != 1:
            continue
        unit = params[0]
        returned = single_return(function)
        if not returned:
            continue
        expression, source_line = returned
        owner = re.search(
            rf"GetOwningPlayer\(\s*{re.escape(unit)}\s*\)\s*==\s*Player\(\s*(\d+)\s*\)",
            expression,
        )
        excludes_structure = re.search(
            rf"not\s+IsUnitType\(\s*{re.escape(unit)}\s*,\s*UNIT_TYPE_STRUCTURE\s*\)",
            expression,
        )
        alive_helpers = [
            helper
            for helper in alive_predicates
            if re.search(
                rf"\b{re.escape(helper)}\(\s*{re.escape(unit)}\s*\)", expression
            )
        ]
        if not owner or not excludes_structure or len(alive_helpers) != 1:
            continue
        alive_helper = alive_helpers[0]
        if not is_exact_conjunction(
            expression,
            [
                rf"\b{re.escape(alive_helper)}\(\s*{re.escape(unit)}\s*\)",
                rf"GetOwningPlayer\(\s*{re.escape(unit)}\s*\)\s*==\s*Player\(\s*\d+\s*\)",
                rf"not\s+IsUnitType\(\s*{re.escape(unit)}\s*,\s*UNIT_TYPE_STRUCTURE\s*\)",
            ],
        ):
            continue
        player_number = int(owner.group(1)) + 1
        source_lines = [source_line]
        source_lines.extend(alive_predicates[alive_helper])
        target_predicates[name] = {
            "value": (
                f"玩家{player_number}所属的存活非建筑单位"
                "（脚本未排除地面或空中）"
            ),
            "source_lines": list(dict.fromkeys(source_lines)),
        }

    rules: list[dict[str, Any]] = []
    for function_name, function in functions.items():
        unit_params = _jass_unit_parameters(function)
        if len(unit_params) < 2:
            continue
        rows = function.get("lines") or []
        ability_reads: list[tuple[str, str, int]] = []
        target_checks: list[tuple[str, str, int]] = []
        for row in rows:
            line = str(row.get("text", ""))
            line_number = int(row["line"])
            for match in re.finditer(
                r"GetUnitAbilityLevel\(\s*([A-Za-z_]\w*)\s*,\s*(\$[0-9A-Fa-f]{8})\s*\)",
                line,
            ):
                if match.group(1) not in unit_params:
                    continue
                ability_id = _rawcode_from_jass_literal(match.group(2))
                if ability_id.startswith("A"):
                    ability_reads.append((ability_id, match.group(1), line_number))
            for predicate in target_predicates:
                for match in re.finditer(
                    rf"\bif\s+not\s+{re.escape(predicate)}\(\s*([A-Za-z_]\w*)\s*\).*\bthen\b",
                    line,
                ):
                    following_lines = [
                        str(next_row.get("text", "")).strip()
                        for next_row in rows[rows.index(row) + 1 : rows.index(row) + 4]
                    ]
                    if match.group(1) in unit_params and "return" in following_lines:
                        target_checks.append((predicate, match.group(1), line_number))

        for ability_id, source_unit, ability_line in ability_reads:
            matching_checks = [
                item for item in target_checks if item[1] != source_unit
            ]
            values = {
                str(target_predicates[predicate]["value"])
                for predicate, _target_unit, _line in matching_checks
            }
            if len(values) != 1:
                continue
            source_lines = [ability_line]
            for predicate, _target_unit, check_line in matching_checks:
                source_lines.append(check_line)
                source_lines.extend(target_predicates[predicate]["source_lines"])
            rules.append(
                {
                    "ability_id": ability_id,
                    "targets": next(iter(values)),
                    "source_lines": list(dict.fromkeys(source_lines)),
                    "execution_function": function_name,
                }
            )
    return rules


def extract_fixed_hero_rules(
    script_text: str,
    ability_texts: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Extract the fixed-hero membership unlocked by the hero-flag action.

    The rule is identified by game text and its registered trigger graph.
    Members come only from UnitAddAbilityBJ calls in that action, so patch
    notes never become data and unrelated ability pools stay excluded.
    """

    trigger_ids = {
        ability_id
        for ability_id, fields in ability_texts.items()
        if any(
            "召唤固定英雄" in strip_warcraft_markup(fields.get(key, ""))
            for key in ("name", "tip", "ubertip")
        )
    }
    if not trigger_ids:
        return []

    functions = _jass_functions(script_text)
    registrations: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    for function in functions.values():
        by_trigger: dict[str, dict[str, Any]] = {}
        for row in function.get("lines") or []:
            line = str(row.get("text", ""))
            condition = re.search(
                r"TriggerAddCondition\(\s*([A-Za-z0-9_]+)\s*,\s*"
                r"Condition\(function\s+([A-Za-z0-9_]+)\)\)",
                line,
            )
            if condition:
                by_trigger.setdefault(condition.group(1), {})["condition"] = condition.group(2)
            action = re.search(
                r"TriggerAddAction\(\s*([A-Za-z0-9_]+)\s*,\s*"
                r"function\s+([A-Za-z0-9_]+)\s*\)",
                line,
            )
            if action:
                by_trigger.setdefault(action.group(1), {}).setdefault("actions", []).append(
                    action.group(2)
                )
        for registration in by_trigger.values():
            condition = functions.get(str(registration.get("condition", "")))
            actions = [
                functions[name]
                for name in registration.get("actions", [])
                if name in functions
            ]
            if condition and actions:
                registrations.append((condition, actions))

    members: dict[str, dict[str, Any]] = {}
    trigger_sources: dict[str, list[str]] = {ability_id: [] for ability_id in trigger_ids}
    matched_triggers: set[str] = set()
    for condition, actions in registrations:
        condition_ids: set[str] = set()
        for row in condition.get("lines") or []:
            for literal in re.findall(
                r"GetSpellAbilityId\(\)\s*==\s*(\$[0-9A-Fa-f]{8})",
                str(row.get("text", "")),
            ):
                ability_id = _rawcode_from_jass_literal(literal)
                if ability_id in trigger_ids:
                    condition_ids.add(ability_id)
                    trigger_sources[ability_id].append(str(row.get("line", "")))
        if not condition_ids:
            continue
        matched_triggers.update(condition_ids)
        for action in actions:
            for row in action.get("lines") or []:
                match = re.search(
                    r"UnitAddAbilityBJ\(\s*(\$[0-9A-Fa-f]{8})\s*,\s*"
                    r"GetTriggerUnit\(\)\s*\)",
                    str(row.get("text", "")),
                )
                if not match:
                    continue
                member_id = _rawcode_from_jass_literal(match.group(1))
                if not member_id or member_id in trigger_ids:
                    continue
                fields = ability_texts.get(member_id, {})
                raw_name = fields.get("tip") or fields.get("name") or member_id
                name = re.sub(
                    r"\s*[（(][A-Za-z][）)]\s*$", "", clean_skill_name(raw_name)
                ) or member_id
                member = members.setdefault(
                    member_id,
                    {
                        "ability_id": member_id,
                        "name": name,
                        "source_file": "raw/war3map.j",
                        "source_lines": [],
                    },
                )
                line_number = str(row.get("line", ""))
                if line_number and line_number not in member["source_lines"]:
                    member["source_lines"].append(line_number)

    if not members or not matched_triggers:
        return []
    trigger_id = sorted(matched_triggers)[0]
    trigger_fields = ability_texts.get(trigger_id, {})
    return [
        {
            "rule_id": "hero-flag-fixed-heroes",
            "name": "英雄旗帜固定英雄",
            "trigger_ability_id": trigger_id,
            "trigger_name": clean_skill_name(
                trigger_fields.get("tip") or trigger_fields.get("name") or trigger_id
            ),
            "source_file": "raw/war3map.j",
            "source_lines": sorted(
                set(trigger_sources.get(trigger_id, [])), key=lambda value: int(value or 0)
            ),
            "text_sources": [
                ref
                for ref in trigger_fields.get("_source_refs", [])
                if isinstance(ref, dict)
            ],
            "members": sorted(members.values(), key=lambda item: item["ability_id"]),
        }
    ]


def _unit_creation_call_specs(
    functions: dict[str, dict[str, Any]],
) -> dict[str, int]:
    """返回建单位调用及其 unit id 参数位置，兼容地图编译器的一层包装。"""
    specs = {
        "CreateNUnitsAtLoc": 1,
        "CreateNUnitsAtLocFacingLocBJ": 1,
        "CreateUnit": 1,
        "CreateUnitAtLoc": 1,
    }
    for function_name, function in functions.items():
        lines = function.get("lines") or []
        if not lines:
            continue
        header = str(lines[0].get("text", ""))
        header_match = re.match(
            r"\s*function\s+[A-Za-z0-9_]+\s+takes\s+(.*?)\s+returns\b",
            header,
        )
        if not header_match or header_match.group(1).strip() == "nothing":
            continue
        parameter_names = [
            part.strip().split()[-1]
            for part in header_match.group(1).split(",")
            if part.strip().split()
        ]
        for row in lines[1:]:
            text = str(row.get("text", ""))
            native_name = next(
                (
                    name
                    for name in ("CreateNUnitsAtLoc", "CreateNUnitsAtLocFacingLocBJ")
                    if f"{name}(" in text
                ),
                "",
            )
            if not native_name:
                continue
            arguments = split_arguments(_balanced_call_arguments(text, native_name))
            if len(arguments) <= 1 or arguments[1] not in parameter_names:
                continue
            specs[function_name] = parameter_names.index(arguments[1])
            break
    return specs


def _created_unit_ids_from_line(line: str, call_specs: dict[str, int]) -> list[str]:
    unit_ids: list[str] = []
    for function_name, unit_id_index in call_specs.items():
        if f"{function_name}(" not in line:
            continue
        arguments = split_arguments(_balanced_call_arguments(line, function_name))
        if len(arguments) <= unit_id_index:
            continue
        literal = arguments[unit_id_index].strip()
        if not re.fullmatch(r"\$[0-9A-Fa-f]{8}", literal):
            continue
        unit_id = _rawcode_from_jass_literal(literal)
        if unit_id and unit_id not in unit_ids:
            unit_ids.append(unit_id)
    return unit_ids


def _ability_talent_text(ability_ids: list[str], catalog: dict[str, Any]) -> str:
    attack = ""
    attack_speed = ""
    for ability_id in ability_ids:
        row = (catalog.get("ability_data") or {}).get(ability_id, {})
        value = str(row.get("DataA1", "")).strip()
        if not value:
            continue
        if row.get("code") == "AIat":
            attack = value.removesuffix(".0")
        elif row.get("code") == "AIas":
            try:
                attack_speed = f"{float(value) * 100:g}%"
            except ValueError:
                continue
    parts = []
    if attack:
        parts.append(f"攻击力增加{attack}")
    if attack_speed:
        parts.append(f"攻击速度提高{attack_speed}")
    return "，".join(parts)


def _equal_damage_value(value: str) -> str:
    match = re.fullmatch(r"\s*(-?\d+(?:\.\d+)?)\s*[-至]\s*(-?\d+(?:\.\d+)?)\s*", value)
    if match and match.group(1) == match.group(2):
        return match.group(1).removesuffix(".0")
    return value.replace("-", " 至 ")


def _balanced_call_arguments(text: str, function_name: str) -> str:
    marker = f"{function_name}("
    start = text.find(marker)
    if start < 0:
        return ""
    open_index = start + len(function_name)
    depth = 0
    for index in range(open_index, len(text)):
        if text[index] == "(":
            depth += 1
        elif text[index] == ")":
            depth -= 1
            if depth == 0:
                return text[open_index + 1 : index]
    return ""


def _soul_formula_endpoint(value: str) -> str:
    compact = re.sub(r"\s+", "", value)
    marker = "GetUnitAbilityLevelSwapped("
    start = compact.find(marker)
    if start < 0:
        return ""
    open_index = start + len("GetUnitAbilityLevelSwapped")
    depth = 0
    end = -1
    for index in range(open_index, len(compact)):
        if compact[index] == "(":
            depth += 1
        elif compact[index] == ")":
            depth -= 1
            if depth == 0:
                end = index
                break
    if end < 0 or "$41305053" not in compact[open_index + 1 : end]:
        return ""
    match = re.match(r"\*([0-9.]+)([+-])([0-9.]+)", compact[end + 1 :])
    if not match:
        return ""
    factor = _plain_number(match.group(1))
    base = _plain_number(match.group(3))
    operator = "＋" if match.group(2) == "+" else "－"
    return f"（吸收个数＋1）×{factor}{operator}{base}"


def _soul_formula_pair(lines: list[str]) -> dict[str, str]:
    formulas: list[str] = []
    for line in lines:
        arguments = _balanced_call_arguments(line, "GetRandomInt")
        if not arguments:
            continue
        parts = split_arguments(arguments)
        if len(parts) != 2:
            continue
        formula = _soul_formula_endpoint(parts[1])
        if formula:
            formulas.append(formula)
        if len(formulas) == 2:
            return {"min": formulas[0], "max": formulas[1]}
    return {}


def extract_prophet_soul_absorb_details(script_text: str) -> dict[str, Any]:
    """提取先知释魂术吸收后对普通怪、光环怪和暴击的攻击范围。"""

    target_lines: list[str] = []
    for function in _jass_functions(script_text).values():
        lines = [item["text"] for item in function.get("lines") or []]
        if any("GetSpellAbilityId()==$41305054" in line for line in lines):
            target_lines = lines
            break
    if not target_lines:
        return {}

    compact_lines = [re.sub(r"\s+", "", line) for line in target_lines]
    critical_index = next(
        (
            index
            for index, line in enumerate(compact_lines)
            if line == "ifGetRandomInt(1,20)==3then"
        ),
        -1,
    )
    normal_index = next(
        (
            index
            for index, line in enumerate(compact_lines)
            if line == "ifGetRandomInt(1,20)==5then"
        ),
        -1,
    )
    if critical_index < 0 or normal_index < 0:
        return {}

    aura_else_index = next(
        (
            index
            for index in range(critical_index + 1, len(compact_lines))
            if compact_lines[index] == "else"
        ),
        -1,
    )
    aura_end_index = next(
        (
            index
            for index in range(aura_else_index + 1, len(compact_lines))
            if compact_lines[index] == "endif"
        ),
        -1,
    )
    normal_end_index = next(
        (
            index
            for index in range(normal_index + 1, len(compact_lines))
            if compact_lines[index] in {"else", "endif"}
        ),
        -1,
    )
    if min(aura_else_index, aura_end_index, normal_end_index) < 0:
        return {}

    result = {
        "normal": _soul_formula_pair(target_lines[normal_index + 1 : normal_end_index]),
        "aura": _soul_formula_pair(target_lines[aura_else_index + 1 : aura_end_index]),
        "critical": _soul_formula_pair(target_lines[critical_index + 1 : aura_else_index]),
    }
    return result if all(len(value) == 2 for value in result.values()) else {}


def apply_prophet_soul_absorb_details(
    skills: list[dict[str, Any]], details: dict[str, Any]
) -> None:
    if not details:
        return
    target = next(
        (item for item in skills if item.get("skill_key") == "A0PT"),
        None,
    )
    if target is None:
        return

    labels = {
        "normal": "普通怪吸收",
        "aura": "光环怪吸收",
        "critical": "暴击吸收",
    }
    target["detail_rows"] = [
        {
            "key": key,
            "label": labels[key],
            "value": f"最小攻击：{details[key]['min']}；最大攻击：{details[key]['max']}",
        }
        for key in ("normal", "aura", "critical")
    ]
    target["comparison_detail_prefix"] = "soul_absorb"
    target["comparison_detail_fields"] = {
        f"{key}:{bound}": details[key][bound]
        for key in ("normal", "aura", "critical")
        for bound in ("min", "max")
    }


def extract_fumo_family_summon_details(
    script_text: str, catalog: dict[str, Any]
) -> dict[str, Any]:
    """提取伏魔家族召唤的狂暴形态、技能池和两套加强天赋。"""

    functions = _jass_functions(script_text)
    family_condition = ""
    for name, function in functions.items():
        body = "\n".join(item["text"] for item in function.get("lines") or [])
        if "GetSpellAbilityId()==$41304E47" in body:
            family_condition = name
            break
    if not family_condition:
        return {}

    trigger_match = re.search(
        rf"TriggerAddCondition\(\s*([A-Za-z0-9_]+)\s*,\s*"
        rf"Condition\(function\s+{re.escape(family_condition)}\)\)",
        script_text,
    )
    if not trigger_match:
        return {}
    action_match = re.search(
        rf"TriggerAddAction\(\s*{re.escape(trigger_match.group(1))}\s*,\s*"
        r"function\s+([A-Za-z0-9_]+)\s*\)",
        script_text,
    )
    if not action_match or action_match.group(1) not in functions:
        return {}

    family_action_name = action_match.group(1)
    family_action = "\n".join(
        item["text"] for item in functions[family_action_name].get("lines") or []
    )
    created_unit_ids = []
    for literal in re.findall(r"CreateNUnitsAtLoc\([^\n]*?(\$[0-9A-Fa-f]{8})", family_action):
        unit_id = _rawcode_from_jass_literal(literal)
        name = str(_unit_strings(unit_id, catalog).get("Name", ""))
        if "狂暴" in name and unit_id not in created_unit_ids:
            created_unit_ids.append(unit_id)

    variants = []
    element_order = {"火焰": 0, "风暴": 1, "大地": 2}
    analyzer = catalog.get("analyzer")
    for unit_id in created_unit_ids:
        name = clean_player_text(_unit_strings(unit_id, catalog).get("Name", unit_id))
        display_name = name.replace("狂暴的", "").replace("狂暴", "").strip() or name
        weapon = (catalog.get("weapons") or {}).get(unit_id, {})
        slots = analyzer.visible_attack_slots(weapon) if analyzer else []
        if not slots:
            continue
        slot = slots[0]
        attack = analyzer.calc_damage_range_for_slot(weapon, slot) or UNKNOWN
        interval = analyzer.to_int_text(weapon.get(f"cool{slot}", "")) or UNKNOWN
        attack_range = analyzer.to_int_text(weapon.get(f"rangeN{slot}", "")) or UNKNOWN
        damage_area = analyzer.to_int_text(weapon.get(f"Farea{slot}", "")) or UNKNOWN
        variants.append(
            {
                "name": display_name,
                "attack": _equal_damage_value(str(attack)),
                "attack_interval": f"{interval}秒" if interval != UNKNOWN else UNKNOWN,
                "attack_range": attack_range,
                "damage_area": damage_area,
            }
        )
    variants.sort(key=lambda item: element_order.get(item["name"], 99))

    skill_names: list[str] = []
    for value in re.findall(r"该随从拥有技能：([^|\"\r\n]+)", family_action):
        name = clean_player_text(value)
        if name and name not in skill_names:
            skill_names.append(name)

    talent_blocks: list[tuple[str, list[str]]] = []
    for function_name, function in functions.items():
        body = "\n".join(item["text"] for item in function.get("lines") or [])
        match = re.search(
            r"if\s+[A-Za-z0-9_]+==7\s+then(.*?)该随从拥有技能：加强天赋",
            body,
            re.S,
        )
        if not match:
            continue
        ability_ids = [
            _rawcode_from_jass_literal(literal)
            for literal in re.findall(r"UnitAddAbilityBJ\(\s*(\$[0-9A-Fa-f]{8})", match.group(1))
        ]
        talent_blocks.append((function_name, [item for item in ability_ids if item]))

    family_ids = next(
        (ids for function_name, ids in talent_blocks if function_name == family_action_name),
        [],
    )
    capture_ids = next(
        (ids for function_name, ids in talent_blocks if function_name != family_action_name),
        [],
    )
    result = {
        "variants": variants,
        "skill_names": skill_names,
        "family_talent": _ability_talent_text(family_ids, catalog),
        "capture_talent": _ability_talent_text(capture_ids, catalog),
    }
    return result if variants and skill_names else {}


def apply_fumo_family_summon_details(
    skills: list[dict[str, Any]], details: dict[str, Any]
) -> None:
    if not details:
        return
    target = next(
        (item for item in skills if item.get("skill_key") == "A0NG"),
        None,
    )
    if target is None:
        return
    rows = [
        {
            "key": f"variant:{item['name']}",
            "label": f"狂暴猫·{item['name']}",
            "value": (
                f"攻击力 {item['attack']}，攻击间隔 {item['attack_interval']}，"
                f"攻击距离 {item['attack_range']}，伤害范围 {item['damage_area']}"
            ),
        }
        for item in details.get("variants") or []
    ]
    skill_names = details.get("skill_names") or []
    if skill_names:
        rows.append(
            {
                "key": "skill_pool",
                "label": f"可获得技能（{len(skill_names)}种）",
                "value": "、".join(skill_names),
            }
        )
    if details.get("family_talent"):
        rows.append(
            {
                "key": "family_talent",
                "label": "家族召唤·加强天赋",
                "value": details["family_talent"],
            }
        )
    if details.get("capture_talent"):
        rows.append(
            {
                "key": "capture_talent",
                "label": "感化捕捉·加强天赋",
                "value": details["capture_talent"],
            }
        )
    target["detail_rows"] = rows
    comparison_fields = {
        f"variant:{item['name']}:attack": item["attack"]
        for item in details.get("variants") or []
    }
    comparison_fields.update(
        {
            f"variant:{item['name']}:attack_interval": item["attack_interval"]
            for item in details.get("variants") or []
        }
    )
    comparison_fields.update(
        {
            f"variant:{item['name']}:attack_range": item["attack_range"]
            for item in details.get("variants") or []
        }
    )
    comparison_fields.update(
        {
            f"variant:{item['name']}:damage_area": item["damage_area"]
            for item in details.get("variants") or []
        }
    )
    comparison_fields["skill_pool"] = "、".join(skill_names)
    comparison_fields["family_talent"] = str(details.get("family_talent", ""))
    comparison_fields["capture_talent"] = str(details.get("capture_talent", ""))
    target["comparison_detail_fields"] = {
        key: value for key, value in comparison_fields.items() if value
    }
    target["comparison_detail_prefix"] = "family_summon"


def _script_probability_values(text: str) -> list[str]:
    values: list[str] = []
    for match in re.finditer(
        r"GetRandomInt\(\s*1\s*,\s*(\d+)\s*\)\s*==\s*(\d+)", text
    ):
        maximum = int(match.group(1))
        if maximum <= 0:
            continue
        probability = 100 / maximum
        value = f"{probability:g}%"
        if value not in values:
            values.append(value)
    for match in re.finditer(
        r"GetRandomInt\(\s*1\s*,\s*100\s*\)\s*<=\s*(\d+(?:\.\d+)?)"
        r"(?!\s*\*)",
        text,
    ):
        value = f"{match.group(1).removesuffix('.0')}%"
        if value not in values:
            values.append(value)
    return values


def _dynamic_attack_type_rules(script_text: str) -> dict[str, dict[str, Any]]:
    functions = _jass_functions(script_text)
    function_by_line = {row["line"]: name for name, function in functions.items() for row in function["lines"]}
    attack_names = {"ATTACK_TYPE_MELEE": "普通", "ATTACK_TYPE_PIERCE": "穿刺", "ATTACK_TYPE_MAGIC": "魔法", "ATTACK_TYPE_CHAOS": "混乱"}
    wrappers = {
        name for name, function in functions.items()
        if any("EXSetAbilityDataString(EXGetUnitAbility(" in row["text"] for row in function["lines"])
    }
    labels: dict[str, dict[str, Any]] = {}
    damage_calls: list[tuple[list[str], int]] = []
    tooltips: list[tuple[list[str], int]] = []
    for function in functions.values():
        rows = function["lines"]
        for index, row in enumerate(rows):
            line = row["text"].strip()
            attack = re.fullmatch(r"set\s+(\w+)\s*=\s*(ATTACK_TYPE_\w+)", line)
            if attack and index + 1 < len(rows):
                label = re.fullmatch(r'set\s+(\w+)\s*=\s*"(普通|穿刺|魔法|混乱)"', rows[index + 1]["text"].strip())
                if label and attack.group(2) in attack_names:
                    bucket = labels.setdefault(label.group(1), {"variables": set(), "types": [], "lines": []})
                    bucket["variables"].add(attack.group(1))
                    actual_type = attack_names[attack.group(2)]
                    if actual_type not in bucket["types"]:
                        bucket["types"].append(actual_type)
                    bucket["lines"].extend([row["line"], rows[index + 1]["line"]])
            damage = _balanced_call_arguments(line, "UnitDamagePointLoc")
            if damage:
                args = split_arguments(damage)
                if len(args) == 7:
                    damage_calls.append((args, row["line"]))
            call = re.match(r"call\s+(\w+)\(", line)
            if call and call.group(1) in wrappers:
                args = split_arguments(_balanced_call_arguments(line, call.group(1)))
                if len(args) == 5 and args[3] == "218" and "造成" in args[4] and "伤害" in args[4]:
                    tooltips.append((args, row["line"]))
    result = {}
    for tooltip, tooltip_line in tooltips:
        ability_id = _rawcode_from_jass_literal(tooltip[1])
        if not ability_id:
            continue
        expression = re.sub(r'"(?:[^"\\]|\\.)*"', "", tooltip[4])
        for label, bucket in labels.items():
            if len(bucket["variables"]) != 1 or not re.search(rf"\b{re.escape(label)}\b", expression):
                continue
            variable = next(iter(bucket["variables"]))
            matches = [(args, line) for args, line in damage_calls if args[0] == tooltip[0] and args[5] == variable]
            damage_types = list(dict.fromkeys(args[6] for args, _line in matches))
            names = {"DAMAGE_TYPE_NORMAL": "普通伤害", "DAMAGE_TYPE_ENHANCED": "强化伤害"}
            if not matches or any(value not in names for value in damage_types):
                continue
            result[ability_id] = {
                "damage_type": "攻击类型按配置：" + "、".join(bucket["types"]) + "；伤害类型按配置：" + "、".join(names[value] for value in damage_types),
                "_source_lines": list(dict.fromkeys(str(line) for line in [tooltip_line, *bucket["lines"], *(line for _args, line in matches)])),
                "_execution_functions": list(dict.fromkeys(function_by_line[line] for _args, line in matches)),
            }
    return result


def extract_script_rule_fields(script_text: str) -> dict[str, dict[str, Any]]:
    """提取能稳定绑定技能 ID 的实际脚本数值，不保存或展示脚本代码。"""

    # Only substitute arrays whose every assignment in this map is the same
    # literal zero. Other stateful coefficients retain their review status.
    assignments: dict[str, set[str]] = {}
    for match in re.finditer(r"^set\s+(\w+)\[[^\n]+?\]\s*=([^\n]+)$", script_text, re.MULTILINE):
        assignments.setdefault(match.group(1), set()).add(match.group(2).strip())
    _FORMULA_CONSTANT_ARRAYS.clear()
    _FORMULA_CONSTANT_ARRAYS.update({name: "0" for name, values in assignments.items() if values and all(re.fullmatch(r"0(?:\.0*)?", value) for value in values)})
    probability_pattern = re.compile(
        r"GetRandomInt\(\s*1\s*,\s*100\s*\)\s*<=\s*"
        r"(\d+(?:\.\d+)?)\s*\*\s*"
        r"GetUnitAbilityLevel(?:Swapped)?\(\s*(\$[0-9A-Fa-f]{8})\s*,"
    )
    collected: dict[str, dict[str, list[str]]] = {}

    def add(ability_id: str, field: str, value: Any, line_number: int | str = "") -> None:
        cleaned = clean_player_text(value)
        if not ability_id or not cleaned or cleaned == UNKNOWN:
            return
        bucket = collected.setdefault(ability_id, {})
        values = bucket.setdefault(field, [])
        if cleaned not in values:
            values.append(cleaned)
        if line_number:
            source_lines = bucket.setdefault("_source_lines", [])
            line_text = str(line_number)
            if line_text not in source_lines:
                source_lines.append(line_text)

    def add_related_unit(ability_id: str, unit_id: str, line_number: int | str) -> None:
        if not ability_id or not unit_id:
            return
        bucket = collected.setdefault(ability_id, {})
        related = bucket.setdefault("_related_unit_ids", [])
        if unit_id not in related:
            related.append(unit_id)
        source_lines = bucket.setdefault("_source_lines", [])
        line_text = str(line_number)
        if line_text and line_text not in source_lines:
            source_lines.append(line_text)

    script_lines = script_text.splitlines()
    for line_number, line in enumerate(script_lines, 1):
        match = re.search(r"SetUnitAbilityLevelSwapped\((\$[0-9A-F]{8}),GetAttacker\(\),R2I\(GetUnitStateSwap\(UNIT_STATE_MANA,GetAttacker\(\)\)\)/(\d+)\)", line)
        if match:
            ability_id = int(match.group(1)[1:], 16).to_bytes(4, 'big').decode('ascii')
            add(ability_id, "effect", f"攻击时按当前魔法值取整后除以{match.group(2)}的整数商设置技能等级；超出等级范围的引擎处理未验证", line_number)

    def raw_damage_amount(line: str) -> str:
        call_match = re.search(r"UnitDamage(TargetBJ|PointLoc)\((.*)\)", line)
        if not call_match:
            return ""
        args = split_arguments(call_match.group(2))
        if call_match.group(1) == "TargetBJ" and len(args) >= 5:
            return args[2]
        if call_match.group(1) == "PointLoc" and len(args) >= 7:
            return args[4]
        return ""

    for line_index, line in enumerate(script_lines):
        amount = raw_damage_amount(line)
        if not amount:
            continue
        amount_ability_ids = [
            _rawcode_from_jass_literal(literal)
            for literal in re.findall(r"\$[0-9A-Fa-f]{8}", amount)
        ]
        amount_ability_ids = [
            ability_id for ability_id in amount_ability_ids if ability_id.startswith("A")
        ]
        if not amount_ability_ids:
            continue
        for damage_row in parse_damage_rows(
            {"script_evidence_refs": [{"code": line}]}
        ):
            for ability_id in amount_ability_ids:
                add(ability_id, "damage", damage_row.get("formula"), line_index + 1)
                add(ability_id, "attack_type", damage_row.get("attack_type"), line_index + 1)
                add(ability_id, "damage_type", damage_row.get("damage_type"), line_index + 1)
                add(ability_id, "range", damage_row.get("range"), line_index + 1)

    for line_index, line in enumerate(script_lines):
        line_number = line_index + 1
        match = probability_pattern.search(line)
        if not match:
            continue
        ability_id = _rawcode_from_jass_literal(match.group(2))
        if not ability_id:
            continue
        factor = match.group(1).removesuffix(".0")
        add(ability_id, "probability", f"技能每级{factor}%", line_number)
        previous_damage = ""
        for previous in reversed(script_lines[max(0, line_index - 5) : line_index]):
            previous_damage = raw_damage_amount(previous)
            if previous_damage:
                break
        depth = 1 if re.match(r"\s*if\b", line) else 0
        for future_index in range(line_index + 1, min(len(script_lines), line_index + 30)):
            future = script_lines[future_index]
            if depth and re.match(r"\s*if\b", future):
                depth += 1
            if re.match(r"\s*endif\b", future):
                depth -= 1
                if depth <= 0:
                    break
            future_amount = raw_damage_amount(future)
            if not future_amount:
                continue
            rows = parse_damage_rows({"script_evidence_refs": [{"code": future}]})
            for row in rows:
                formula = row.get("formula", "")
                if formula and "当前没有完整中文公式" not in formula:
                    add(ability_id, "damage", formula, future_index + 1)
                if previous_damage and future_amount == previous_damage:
                    add(
                        ability_id,
                        "damage",
                        "与同一触发中的主伤害相同",
                        future_index + 1,
                    )
                add(ability_id, "attack_type", row.get("attack_type"), future_index + 1)
                add(ability_id, "damage_type", row.get("damage_type"), future_index + 1)
                add(ability_id, "range", row.get("range"), future_index + 1)

    functions = _jass_functions(script_text)
    for target_rule in _script_target_rules(functions):
        ability_id = str(target_rule["ability_id"])
        for source_line in target_rule["source_lines"]:
            add(ability_id, "targets", target_rule["targets"], source_line)
        bucket = collected.setdefault(ability_id, {})
        execution_functions = bucket.setdefault("_execution_functions", [])
        execution_function = str(target_rule["execution_function"])
        if execution_function not in execution_functions:
            execution_functions.append(execution_function)
    unit_creation_call_specs = _unit_creation_call_specs(functions)
    event_labels = {
        "EVENT_PLAYER_UNIT_ATTACKED": "攻击时",
        "EVENT_PLAYER_UNIT_SPELL_EFFECT": "主动施放",
        "EVENT_PLAYER_UNIT_SPELL_CAST": "主动施放",
        "EVENT_PLAYER_UNIT_SPELL_FINISH": "主动施放",
        "EVENT_PLAYER_UNIT_DEATH": "单位死亡时",
        "EVENT_PLAYER_UNIT_DAMAGED": "受到伤害时",
    }
    registrations: list[dict[str, Any]] = []
    for function in functions.values():
        by_trigger: dict[str, dict[str, Any]] = {}
        for row in function["lines"]:
            line = row["text"]
            event_match = re.search(
                r"TriggerRegisterAnyUnitEventBJ\(\s*([A-Za-z0-9_]+)\s*,\s*(EVENT_PLAYER_UNIT_[A-Z_]+)",
                line,
            )
            if event_match:
                by_trigger.setdefault(event_match.group(1), {})["event"] = event_match.group(2)
            condition_match = re.search(
                r"TriggerAddCondition\(\s*([A-Za-z0-9_]+)\s*,\s*Condition\(function\s+([A-Za-z0-9_]+)\)\)",
                line,
            )
            if condition_match:
                by_trigger.setdefault(condition_match.group(1), {})["condition"] = condition_match.group(2)
            action_match = re.search(
                r"TriggerAddAction\(\s*([A-Za-z0-9_]+)\s*,\s*function\s+([A-Za-z0-9_]+)\s*\)",
                line,
            )
            if action_match:
                by_trigger.setdefault(action_match.group(1), {}).setdefault("actions", []).append(
                    action_match.group(2)
                )
        registrations.extend(by_trigger.values())

    for registration in registrations:
        condition = functions.get(str(registration.get("condition", "")))
        actions = [
            functions[name]
            for name in registration.get("actions", [])
            if name in functions
        ]
        related_rows = [*(condition or {}).get("lines", []), *[row for action in actions for row in action["lines"]]]
        ability_ids: list[str] = []
        identity_rows = (condition or {}).get("lines", []) or related_rows
        for row in identity_rows:
            for literal in re.findall(r"\$[0-9A-Fa-f]{8}", row["text"]):
                ability_id = _rawcode_from_jass_literal(literal)
                if ability_id.startswith("A") and ability_id not in ability_ids:
                    ability_ids.append(ability_id)
        if not ability_ids:
            for row in related_rows:
                for literal in re.findall(
                    r"GetSpellAbilityId\(\)\s*==\s*(\$[0-9A-Fa-f]{8})",
                    row["text"],
                ):
                    ability_id = _rawcode_from_jass_literal(literal)
                    if ability_id.startswith("A") and ability_id not in ability_ids:
                        ability_ids.append(ability_id)
        if not ability_ids:
            for row in related_rows:
                for literal in re.findall(
                    r"GetUnitAbilityLevelSwapped\(\s*(\$[0-9A-Fa-f]{8})\s*,"
                    r"\s*GetAttacker\(\)\s*\)",
                    row["text"],
                ):
                    ability_id = _rawcode_from_jass_literal(literal)
                    if ability_id.startswith("A") and ability_id not in ability_ids:
                        ability_ids.append(ability_id)
        if not ability_ids:
            continue

        event = event_labels.get(str(registration.get("event", "")), "")
        if event:
            for ability_id in ability_ids:
                add(ability_id, "trigger", event, related_rows[0]["line"] if related_rows else "")
        if condition:
            for row in condition["lines"]:
                for probability in _script_probability_values(row["text"]):
                    for ability_id in ability_ids:
                        add(ability_id, "probability", probability, row["line"])

        for action in actions:
            creates_timed_unit = any(
                _created_unit_ids_from_line(row["text"], unit_creation_call_specs)
                for row in action["lines"]
            )
            default_action_ids = list(ability_ids) if len(ability_ids) == 1 else []
            active_branch_ids = list(default_action_ids)
            branch_stack: list[list[str]] = []
            local_formulas: dict[str, str] = {}
            local_ability_ids: dict[str, str] = {}
            for row in action["lines"]:
                line = row["text"]
                stripped = line.strip()
                assignment_match = re.match(
                    r"\s*set\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s*$", line
                )
                if assignment_match:
                    variable, formula = assignment_match.groups()
                    local_formulas[variable] = formula
                    ability_literal = re.search(
                        r"GetUnitAbilityLevelSwapped\(\s*(\$[0-9A-Fa-f]{8})\s*,",
                        formula,
                    )
                    if ability_literal:
                        local_ability_ids[variable] = _rawcode_from_jass_literal(
                            ability_literal.group(1)
                        )
                    else:
                        local_ability_ids.pop(variable, None)
                branch_ids = [
                    _rawcode_from_jass_literal(literal)
                    for literal in re.findall(
                        r"GetSpellAbilityId\(\)\s*==\s*(\$[0-9A-Fa-f]{8})",
                        line,
                    )
                ]
                branch_ids.extend(
                    _rawcode_from_jass_literal(literal)
                    for literal in re.findall(
                        r"GetUnitAbilityLevelSwapped\(\s*(\$[0-9A-Fa-f]{8})\s*,"
                        r"\s*GetAttacker\(\)\s*\)",
                        line,
                    )
                )
                if re.match(r"(?:if|elseif)\b", stripped):
                    branch_ids.extend(
                        ability_id
                        for variable, ability_id in local_ability_ids.items()
                        if re.search(rf"\b{re.escape(variable)}\b", stripped)
                    )
                branch_ids = [
                    ability_id
                    for ability_id in branch_ids
                    if ability_id in ability_ids
                ]
                if re.match(r"if\b", stripped):
                    branch_stack.append(list(active_branch_ids))
                    if branch_ids:
                        active_branch_ids = branch_ids
                elif re.match(r"elseif\b", stripped):
                    active_branch_ids = (
                        branch_ids
                        if branch_ids
                        else list(branch_stack[-1] if branch_stack else default_action_ids)
                    )
                elif re.match(r"else\b", stripped):
                    active_branch_ids = list(
                        branch_stack[-1] if branch_stack else default_action_ids
                    )
                elif re.match(r"endif\b", stripped):
                    active_branch_ids = (
                        branch_stack.pop()
                        if branch_stack
                        else list(default_action_ids)
                    )
                row_ability_ids = active_branch_ids
                resource_call = _balanced_call_arguments(line, "SetPlayerStateBJ")
                if resource_call:
                    resource_args = split_arguments(resource_call)
                    if len(resource_args) == 3 and resource_args[1] in {"PLAYER_STATE_RESOURCE_GOLD", "PLAYER_STATE_RESOURCE_LUMBER"}:
                        getter = _balanced_call_arguments(resource_args[2], "GetPlayerState")
                        getter_args = split_arguments(getter) if getter else []
                        prefix = f"GetPlayerState({getter})"
                        if getter_args == resource_args[:2] and resource_args[2].startswith(prefix):
                            amount = re.fullmatch(r"\s*-\s*(\d+(?:\.\d*)?)\s*", resource_args[2][len(prefix):])
                            if amount:
                                unit = "金币" if resource_args[1].endswith("GOLD") else "木材"
                                for ability_id in row_ability_ids:
                                    add(ability_id, "resource_cost", f"脚本扣除{_plain_number(amount.group(1))}{unit}", row["line"])
                for unit_id in _created_unit_ids_from_line(
                    line, unit_creation_call_specs
                ):
                    for ability_id in row_ability_ids:
                        add_related_unit(ability_id, unit_id, row["line"])
                resolved_line = line
                # Optimised JASS commonly stores ability level/formula parts in
                # scalar locals before the damage call.  Resolve those locals
                # at the call site so a compiler representation change does
                # not become a gameplay change.  Repeating the pass also
                # resolves locals defined in terms of earlier locals.
                for _ in range(4):
                    previous_line = resolved_line
                    for variable, formula in local_formulas.items():
                        if re.search(rf"\b{re.escape(variable)}\s*\(", resolved_line):
                            continue
                        resolved_line = re.sub(
                            rf"\b{re.escape(variable)}\b",
                            f"({formula})",
                            resolved_line,
                        )
                    if resolved_line == previous_line:
                        break
                damage_rows = parse_damage_rows(
                    {"script_evidence_refs": [{"code": resolved_line}]}
                )
                for damage_row in damage_rows:
                    for ability_id in row_ability_ids:
                        add(ability_id, "damage", damage_row.get("formula"), row["line"])
                        add(
                            ability_id,
                            "attack_type",
                            damage_row.get("attack_type", ""),
                            row["line"],
                        )
                        add(
                            ability_id,
                            "damage_type",
                            damage_row.get("damage_type", ""),
                            row["line"],
                        )
                        add(ability_id, "range", damage_row.get("range"), row["line"])

                life_percent_match = re.search(
                    r"SetUnitLifePercentBJ\(.*?,\s*GetUnitLifePercent\(.*?\)"
                    r"\s*\*\s*([0-9.]+)\s*\)",
                    line,
                )
                if life_percent_match:
                    factor = float(life_percent_match.group(1))
                    removed = _plain_number((1 - factor) * 100)
                    threshold_match = re.search(
                        r"if\s+[A-Za-z_]\w*\s*>=\s*(\d+)",
                        "\n".join(item["text"] for item in action["lines"]),
                    )
                    prefix = (
                        f"前{threshold_match.group(1)}次只计数；之后"
                        if threshold_match
                        else ""
                    )
                    for ability_id in row_ability_ids:
                        add(
                            ability_id,
                            "damage",
                            f"{prefix}扣除目标当前生命值{removed}%",
                            row["line"],
                        )
                        add(
                            ability_id,
                            "effect",
                            "直接修改目标当前生命百分比，不是普通伤害事件",
                            row["line"],
                        )

                timed_match = re.search(
                    r"UnitApplyTimedLifeBJ\(\s*([0-9]+(?:\.[0-9]*)?)\s*,", line
                )
                if timed_match:
                    seconds = timed_match.group(1).rstrip(".").removesuffix(".0")
                    for ability_id in row_ability_ids:
                        add(ability_id, "duration", f"持续{seconds}秒", row["line"])

                if creates_timed_unit and "SetUnitState(" in line and "ConvertUnitState(18)" in line:
                    call_match = re.search(r"SetUnitState\((.*)\)", line)
                    args = split_arguments(call_match.group(1)) if call_match else []
                    if len(args) >= 3:
                        formula = humanize_formula(args[-1])
                        if formula and "当前没有完整中文公式" not in formula:
                            for ability_id in row_ability_ids:
                                add(
                                    ability_id,
                                    "damage",
                                    f"召唤单位攻击力{formula}",
                                    row["line"],
                                )

    result: dict[str, dict[str, Any]] = {}
    for ability_id, fields in collected.items():
        result[ability_id] = {}
        for field, values in fields.items():
            result[ability_id][field] = values if field.startswith("_") else "；".join(values)
    for ability_id, fields in _dynamic_attack_type_rules(script_text).items():
        result.setdefault(ability_id, {})["damage_type"] = fields["damage_type"]
        result[ability_id]["_execution_functions"] = fields["_execution_functions"]
        source_lines = result[ability_id].setdefault("_source_lines", [])
        source_lines.extend(line for line in fields["_source_lines"] if line not in source_lines)
    mammoth_resolved = resolve_mammoth_damage(script_text)
    for ability_id in ('A0M8', 'A0MA'):
        result.setdefault(ability_id, {})['_formula_coverage'] = {
            'status': 'supported' if ability_id in mammoth_resolved else 'unsupported',
            'reason': 'reviewed_local_damage_block' if ability_id in mammoth_resolved else 'local_damage_block_proof_missing',
        }
    for ability_id, resolved in mammoth_resolved.items():
        result.setdefault(ability_id, {})['_resolved_damage'] = resolved['text']
        result[ability_id].setdefault('_source_lines', []).extend(resolved['source_lines'])
    for ability_id, reviewed in reviewed_combat_rules(script_text).items():
        result.setdefault(ability_id, {}).update({'_reviewed_fields': reviewed['_reviewed_fields'], '_reviewed_source_lines': reviewed['_source_lines']})
        result[ability_id].setdefault('_source_lines', []).extend(reviewed['_source_lines'])
    for ability_id, value in resolve_verified_tower_damage(script_text).items():
        bucket = result.setdefault(ability_id, {})
        bucket['_resolved_damage'] = value
        attack_types = [
            label
            for label in ATTACK_TYPES.values()
            if f"{label.removesuffix('伤害')}攻击类型" in value
        ]
        damage_types = [
            label
            for label in DAMAGE_TYPES.values()
            if label != "未知结算" and label in value
        ]
        if attack_types:
            bucket['attack_type'] = "；".join(dict.fromkeys(attack_types))
        if damage_types:
            bucket['damage_type'] = "；".join(dict.fromkeys(damage_types))
    return result


def _dynamic_script_rule_fields(source_items: list[dict[str, Any]]) -> dict[str, str]:
    collected: dict[str, list[str]] = {}

    def add(field: str, value: Any) -> None:
        cleaned = clean_player_text(value)
        if not cleaned or cleaned == UNKNOWN:
            return
        values = collected.setdefault(field, [])
        for item in (part.strip() for part in cleaned.split("；")):
            if item and item not in values:
                values.append(item)

    for source in source_items:
        for item in source.get("dynamic_descriptions") or []:
            text = str(item.get("text", "")) if isinstance(item, dict) else str(item)
            for formula in extract_damage_formulas(text):
                add("damage", formula)
            damage_type = infer_damage_types(text, [])
            if damage_type:
                add("damage_type", damage_type)
            for field, value in (
                ("cooldown", extract_cooldown(text)),
                ("range", extract_ranges(text)),
                ("probability", extract_probability(text)),
                ("trigger", infer_trigger(text)),
                ("duration", extract_duration(text)),
                ("resource_cost", extract_resource_cost(text)),
                ("targets", extract_targets(text)),
            ):
                if value:
                    add(field, value)
            for value in extract_effects(text):
                add("effect", value)
    return {field: "；".join(values) for field, values in collected.items()}


def extract_duration(text: str) -> str:
    values: list[str] = []
    for match in re.finditer(
        r"((?:持续(?:时间)?(?:随机)?|眩晕(?:时间)?(?:为)?|晕眩(?:时间)?(?:为)?|减速|沉默|定身|禁锢|无敌|存在)"
        r"(?:敌人|敌方单位|目标)?\s*[0-9.]+(?:\s*[-至]\s*[0-9.]+)?\s*(?:秒|[sS]|波|次))",
        clean_player_text(text),
    ):
        value = re.sub(r"\s+", "", match.group(1))
        if value not in values:
            values.append(value)
    return "、".join(values)


def extract_damage_formulas(text: str) -> list[str]:
    values: list[str] = []
    cleaned_text = strip_warcraft_markup(text)

    def add(value: Any) -> None:
        formula = clean_player_text(value)
        formula = re.sub(r"点的?$", "", formula)
        if formula and formula not in values:
            values.append(formula)

    for match in re.finditer(
        r"初始攻击力(?:为|[:：])?\s*\[?([0-9.]+(?:\s*[-至]\s*[0-9.]+)?)\]?",
        cleaned_text,
    ):
        add(f"召唤单位初始攻击力{match.group(1).replace(' ', '').removesuffix('.0')}")
    for match in re.finditer(
        r"具有\s*\[?([0-9.]+(?:\s*[-至]\s*[0-9.]+)?)\]?\s*"
        r"(?:点)?(?:普通|穿刺|魔法|混乱|通用|强化|英雄)?攻击力",
        cleaned_text,
    ):
        add(f"召唤单位攻击力{match.group(1).replace(' ', '').removesuffix('.0')}")
    for match in re.finditer(
        r"每点(力量|敏捷|智力)增加\s*\[?([0-9.]+)\]?\s*点?攻击力", cleaned_text
    ):
        add(f"每点{match.group(1)}增加{match.group(2).removesuffix('.0')}点攻击力")
    for match in re.finditer(
        r"每(?:加|增加)\s*([0-9.]+)\s*点?(力量|敏捷|智力)"
        r"增加\s*([0-9.]+)\s*点?攻击力",
        cleaned_text,
    ):
        add(
            f"每{match.group(1).removesuffix('.0')}点{match.group(2)}"
            f"增加{match.group(3).removesuffix('.0')}点攻击力"
        )
    for match in re.finditer(
        r"造成(?:与)?([\u4e00-\u9fff]{1,8})(?:英雄)?(?:同等|相同)伤害", cleaned_text
    ):
        add(f"{match.group(1)}基础攻击力100%")
    for match in re.finditer(
        r"造成([\u4e00-\u9fff]{1,8})([0-9.]+)%的伤害", cleaned_text
    ):
        add(f"{match.group(1)}基础攻击力{match.group(2)}%")
    for match in re.finditer(
        r"(?:额外)?附带(?:攻击力)?\s*([0-9.]+)%\s*的?[^。；]{0,16}伤害",
        cleaned_text,
    ):
        add(f"攻击力{match.group(1).removesuffix('.0')}%")
    for match in re.finditer(
        r"每秒\s*([0-9.]+)\s*点?(?:的)?[^。；]{0,10}伤害", cleaned_text
    ):
        add(f"每秒{match.group(1).removesuffix('.0')}")
    for match in re.finditer(
        r"拥有([\u4e00-\u9fff]{1,8})(?:英雄)?基础(?:伤害|攻击力)"
        r"([0-9.]+)%\s*\+\s*\[([^\[\]]+)\]%\s*的攻击力",
        cleaned_text,
    ):
        add(
            f"{match.group(1)}基础攻击力乘（{match.group(2)}%+"
            f"{clean_player_text(match.group(3))}%）"
        )

    for clause in re.split(r"[。；]", cleaned_text):
        if "伤害" not in clause:
            continue
        bracketed = re.findall(r"\[([^\[\]]+)\](?:\s*([*/]\s*[0-9.]+))?", clause)
        for raw_formula, suffix in bracketed:
            raw_formula = re.sub(
                r"(?<![A-Za-z])(?:X|Y|Z)(?![A-Za-z])", "倍率", raw_formula
            ) + suffix
            formula = clean_player_text(raw_formula)
            if (
                not formula
                or ("伤害" in formula and "最大伤害" not in formula)
                or ":" in formula
                or re.search(r"冷却|几率|概率|范围|持续|重置|减少|增加|眩晕|晕眩|沉默|禁锢", formula)
                or not re.search(r"\d|力量|敏捷|智力|属性|攻击力|魔法值|技能等级", formula)
            ):
                continue
            add(formula)
        plain_clause = re.sub(r"\[[^\]]+\](?:\s*[*/]\s*[0-9.]+)?", "", clause)
        match = re.search(
            r"(?:造成|受到|伤害(?:值)?(?:为|：))\s*(?:每秒|一次|额外)?\s*"
            r"([^，。；]{1,60}?)(?:点)?(?:无视护甲)?(?:普通|穿刺|魔法|混乱|通用|强化)?伤害",
            plain_clause,
        )
        if match:
            formula = clean_player_text(match.group(1))
            meaningful = bool(
                re.search(r"力量|敏捷|智力|属性|攻击力|魔法值", formula)
                or re.search(r"\d", formula)
            )
            range_only = bool(re.fullmatch(r"[0-9.]+(?:（[0-9.]+）)?范围", formula))
            if formula and meaningful and not range_only and formula not in values:
                add(formula)
        for range_match in re.finditer(
            r"(?<![0-9])([0-9]+(?:\.[0-9]+)?\s*[-至]\s*[0-9]+(?:\.[0-9]+)?)"
            r"(?:点)?(?:的)?(?:普通|穿刺|魔法|混乱|通用|强化)?伤害",
            plain_clause,
        ):
            formula = clean_player_text(range_match.group(1)).replace(" ", "")
            add(formula)
    return values


def extract_resource_cost(text: str) -> str:
    values: list[str] = []
    cleaned = strip_warcraft_markup(text)
    for cost_match in re.finditer(
        r"(?:消耗|耗费|升级需要|需要消耗)([^。；]{0,80})", cleaned
    ):
        clause = cost_match.group(1)
        for match in re.finditer(
            r"(\[[^\]]+\]|(?:技能等级|英雄等级|总属性|力量|敏捷|智力)"
            r"(?:\s*[乘*+\-/]\s*[0-9.]+)+|[0-9.]+(?:/[0-9.]+)+|[0-9.]+万?|智力)"
            r"\s*点?\s*(魔法值|魔法(?!伤害)|法力|金币|木材|力量|敏捷|智力)",
            clause,
        ):
            amount = clean_player_text(match.group(1).strip("[]")).removesuffix(".0")
            unit = match.group(2)
            separator = "点" if unit in {"魔法值", "魔法", "法力", "力量", "敏捷", "智力"} else ""
            value = f"{amount}{separator}{unit}"
            if value not in values:
                values.append(value)
    return "、".join(values)


def extract_targets(text: str) -> str:
    cleaned = clean_player_text(text)
    values: list[str] = []
    for phrase in (
        "范围内敌人",
        "附近敌人",
        "目标敌人",
        "地面敌人",
        "敌方地面单位",
        "空中敌人",
        "所有敌人",
        "单一敌人",
        "友军单位",
        "自身",
    ):
        if phrase in cleaned and phrase not in values:
            values.append(phrase)
    for match in re.finditer(r"(?:攻击|作用于)\s*([0-9]+)\s*个敌人", cleaned):
        value = f"最多{match.group(1)}个敌人"
        if value not in values:
            values.append(value)
    return "、".join(values)


def extract_effects(text: str) -> list[str]:
    values: list[str] = []
    for clause in re.split(r"[。；]", clean_player_text(text)):
        value = clause.split("天赋：", 1)[0].strip(" ，,")
        if not value:
            continue
        if re.search(
            r"增加|减少|扣除|削减|提升|降低|提高|恢复|召唤|分裂|传送|遣返|"
            r"眩晕|晕眩|减速|沉默|定身|禁锢|切换|重置|锁定|"
            r"吸收|复制|偷取|变身|获得|失效|无视护甲|"
            r"\d+(?:\.\d+)?倍(?:攻速|攻击速度)|"
            r"有\s*\d+(?:\.\d+)?%[^。；]{0,25}",
            value,
        ) and value not in values:
            values.append(value)
    return values


def _level_values(
    raw_fields: dict[str, Any], prefixes: tuple[str, ...], unit: str = ""
) -> str:
    rows: list[tuple[int, str]] = []
    seen: set[tuple[int, str]] = set()
    for key, raw_value in raw_fields.items():
        match = re.fullmatch(r"([A-Za-z]+)(\d+)", str(key))
        if not match or not any(match.group(1).lower().startswith(item.lower()) for item in prefixes):
            continue
        value = _actual_value(raw_value)
        if value == "":
            continue
        marker = (int(match.group(2)), value.removesuffix(".0"))
        if marker in seen:
            continue
        seen.add(marker)
        rows.append(marker)
    rows.sort()
    return "；".join(
        f"{chinese_ordinal(level)}级 {value}{unit}" for level, value in rows
    )


def _ability_targets(raw_fields: dict[str, Any]) -> str:
    targets = {
        key: value for key, value in raw_fields.items()
        if re.fullmatch(r"targs\d+", key, flags=re.IGNORECASE)
        and str(value).strip() not in {"", "_", "-"}
    }
    leveled = _level_values(targets, ("targs",))
    legacy = _actual_value(raw_fields.get("targs"))
    return clean_player_text(leveled or (legacy if legacy not in {"_", "-"} else ""))


def _plain_number(value: Any) -> str:
    text = str(value or "").strip()
    try:
        number = float(text)
    except ValueError:
        return text
    return str(int(number)) if number.is_integer() else f"{number:g}"


def _object_level_numbers(row: dict[str, str], prefix: str) -> list[str]:
    try:
        levels = max(1, int(float(row.get("levels", "1"))))
    except ValueError:
        levels = 1
    return [
        _plain_number(row.get(f"{prefix}{level}"))
        for level in range(1, levels + 1)
        if str(row.get(f"{prefix}{level}", "")).strip() not in {"", "-"}
    ]


def _tooltip_per_second_values(descriptions: list[str]) -> list[str]:
    values: list[str] = []
    for description in descriptions:
        for match in re.finditer(
            r"每秒\s*([0-9.]+)\s*点?(?:的)?[^。；，,]{0,10}伤害",
            strip_warcraft_markup(str(description)),
        ):
            value = _plain_number(match.group(1))
            if value not in values:
                values.append(value)
    return values


def _compact_series(values: list[str]) -> str:
    return values[0] if values and len(set(values)) == 1 else "/".join(values)


def _object_damage_evidence(
    row: dict[str, str], descriptions: list[str]
) -> dict[str, str]:
    """把对象编辑器中的伤害字段转换成玩家可读数据，并显式保留冲突。"""

    code = row.get("code", "")
    result: dict[str, str] = {}
    if code == "AHbh":
        chances = _object_level_numbers(row, "DataA")
        damages = _object_level_numbers(row, "DataC")
        if damages:
            fixed_damage = _compact_series(damages)
            scaling = [
                formula
                for description in descriptions
                for formula in extract_damage_formulas(description)
                if "攻击力" in formula and "%" in formula
            ]
            if scaling:
                result["damage"] = (
                    f"地图对象：额外{fixed_damage}点；游戏内说明：额外"
                    f"{'/'.join(dict.fromkeys(scaling))}（来源冲突，需人工核对）"
                )
            else:
                result["damage"] = f"额外伤害{fixed_damage}点"
        if chances:
            result["probability"] = _compact_series(chances) + "%"
        return result

    if code == "Aroc":
        damages = _object_level_numbers(row, "DataA")
        targets = _object_level_numbers(row, "DataC")
        if damages:
            text = f"每个目标{_compact_series(damages)}点"
            if targets:
                text += f"；目标数{_compact_series(targets)}"
            result["damage"] = text
        return result

    if code == "Aspo":
        object_values = _object_level_numbers(row, "DataA")
        tooltip_values = _tooltip_per_second_values(descriptions)
        if object_values:
            object_text = "/".join(object_values)
            if tooltip_values and tooltip_values != object_values:
                result["damage"] = (
                    f"地图对象：每秒{object_text}点；游戏内说明：每秒"
                    f"{'/'.join(tooltip_values)}点（来源冲突，需人工核对）"
                )
            else:
                result["damage"] = f"每秒{object_text}点"
        return result

    if code == "Abof":
        raw_values = _object_level_numbers(row, "DataA")
        object_values = [_plain_number(float(value) * 5) for value in raw_values]
        tooltip_values = _tooltip_per_second_values(descriptions)
        if object_values:
            object_text = "/".join(object_values)
            if tooltip_values and tooltip_values != object_values:
                result["damage"] = (
                    f"地图对象：每秒{object_text}点；游戏内说明：每秒"
                    f"{'/'.join(tooltip_values)}点（来源冲突，需人工核对）"
                )
            else:
                result["damage"] = f"每秒{object_text}点"
        return result
    return result


def _store_actual_field(
    fields: dict[str, str],
    prefix: str,
    field: str,
    value: Any,
    primary: bool,
) -> None:
    text = _actual_value(value)
    if not text:
        return
    nested_key = f"{prefix}{field}"
    for key in (nested_key, field if primary else ""):
        if not key:
            continue
        existing = fields.get(key, "")
        values = [item for item in existing.split("；") if item]
        for item in (part.strip() for part in text.split("；")):
            if item and item not in values:
                values.append(item)
        fields[key] = "；".join(values)


def _hero_skill_source_groups(
    tower: dict[str, Any], profile: dict[str, Any]
) -> dict[str, list[str]]:
    groups: dict[str, list[str]] = {}
    for action in profile.get("learn_actions") or []:
        trigger = str(action.get("trigger_ability_id", "")).strip()
        learned = str(action.get("learned_ability_id", "")).strip()
        if not trigger:
            continue
        group = groups.setdefault(trigger, [trigger])
        if learned and learned not in group:
            group.append(learned)
    for ability_id in profile.get("child_ability_ids") or []:
        ability_id = str(ability_id).strip()
        if ability_id:
            groups.setdefault(ability_id, [ability_id])
    for ability_id in profile.get("supplemental_ability_ids") or []:
        ability_id = str(ability_id).strip()
        if ability_id:
            groups.setdefault(ability_id, [ability_id])
    if not groups:
        for panel in profile.get("skill_panels") or []:
            ability_id = str(panel.get("ability_id", "")).strip()
            if ability_id:
                groups.setdefault(ability_id, [ability_id])
        for skill in tower.get("skills") or []:
            ability_id = str(skill.get("ability_id", "")).strip()
            if ability_id:
                groups.setdefault(ability_id, [ability_id])
    return groups


def _ability_source_lookup(
    tower: dict[str, Any], profile: dict[str, Any]
) -> dict[str, list[dict[str, Any]]]:
    result: dict[str, list[dict[str, Any]]] = {}
    for item in [
        *(tower.get("skills") or []),
        *(profile.get("child_abilities") or []),
        *(profile.get("learned_abilities") or []),
        *(profile.get("supplemental_abilities") or []),
    ]:
        ability_id = str(item.get("ability_id", "")).strip()
        if ability_id:
            result.setdefault(ability_id, []).append(item)
    return result


def _actual_skill_source_refs(
    ability_ids: list[str],
    source_lookup: dict[str, list[dict[str, Any]]],
    ability_texts: dict[str, dict[str, Any]],
    ability_data: dict[str, dict[str, str]],
    script_rule_fields: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, str]]:
    refs: list[dict[str, str]] = []
    seen: set[tuple[str, str, str, str]] = set()

    def add(
        ability_id: str,
        source_file: Any,
        source_line: Any,
        source_type: str,
        raw_field: Any = "",
    ) -> None:
        marker = (
            ability_id,
            str(source_file or "").strip(),
            str(source_line or "").strip(),
            str(raw_field or "").strip(),
        )
        if not marker[1] or marker in seen:
            return
        seen.add(marker)
        refs.append(
            {
                "ability_id": ability_id,
                "source_file": marker[1],
                "source_line": marker[2],
                "source_type": source_type,
                "raw_field": marker[3],
            }
        )

    for ability_id in ability_ids:
        for ref in ability_texts.get(ability_id, {}).get("_source_refs", []):
            add(
                ability_id,
                ref.get("source_file"),
                ref.get("source_line"),
                str(ref.get("source_type") or "game_text"),
                ref.get("raw_field"),
            )
        for item in source_lookup.get(ability_id, []):
            for dynamic in item.get("dynamic_descriptions") or []:
                add(
                    ability_id,
                    "war3map.j",
                    dynamic.get("source_line"),
                    "runtime_description",
                    "dynamic_description",
                )
            for script_ref in item.get("script_evidence_refs") or []:
                add(
                    ability_id,
                    "war3map.j",
                    script_ref.get("line") or script_ref.get("source_line"),
                    "script_calculation",
                    "",
                )
            raw_fields = item.get("raw_fields") or {}
            for source_name in ("AbilityData.slk", "war3map.w3a"):
                if raw_fields.get(source_name):
                    add(
                        ability_id,
                        "Units__AbilityData.slk"
                        if source_name == "AbilityData.slk"
                        else source_name,
                        "",
                        "object_data",
                        "",
                    )
        if ability_data.get(ability_id):
            add(
                ability_id,
                "Units__AbilityData.slk",
                "",
                "object_data",
                "",
            )
        for source_line in (script_rule_fields or {}).get(ability_id, {}).get(
            "_source_lines", []
        ):
            add(
                ability_id,
                "war3map.j",
                source_line,
                "script_calculation",
                "",
            )
        reviewed = (script_rule_fields or {}).get(ability_id, {}).get('_reviewed_fields', {})
        for field_key in reviewed:
            for source_line in (script_rule_fields or {}).get(ability_id, {}).get('_reviewed_source_lines', []):
                add(ability_id, 'war3map.j', source_line, 'reviewed_script_calculation', field_key)
        for related_unit_id in (script_rule_fields or {}).get(ability_id, {}).get(
            "_related_unit_ids", []
        ):
            for source_file in (
                "Units__UnitWeapons.slk",
                "Units__UnitAbilities.slk",
                "Units__AbilityData.slk",
            ):
                add(
                    ability_id,
                    source_file,
                    "",
                    "related_unit_data",
                    f"related_unit:{related_unit_id}",
                )
    return refs


def _button_state_resource_cost(tip: str) -> str:
    """Keep toggle states together; a button cost is not an on-hit timing rule."""
    states = []
    for part in clean_player_text(tip).split("；"):
        match = re.search(r"\[([^\]]+)\].*?(不消耗魔法|消耗(?:魔法)?\s*(\d+(?:\.\d+)?)点魔法)", part)
        if not match:
            return ""
        states.append(f"{match.group(1)}：{match.group(3) or '0'}点魔法")
    return "按钮说明（各状态）：" + "、".join(states) if len(states) > 1 else ""


def _actual_skill_fields(
    ability_ids: list[str],
    source_lookup: dict[str, list[dict[str, Any]]],
    ability_texts: dict[str, dict[str, str]],
    ability_data: dict[str, dict[str, str]],
    script_rule_fields: dict[str, dict[str, Any]],
    supplemental_descriptions: list[str] | None = None,
    unit_catalog: dict[str, Any] | None = None,
    object_evidence_ids: set[str] | None = None,
) -> dict[str, str]:
    fields: dict[str, str] = {}
    source_items: list[dict[str, Any]] = []
    object_candidates: dict[str, list[tuple[int, str]]] = {}
    script_candidates: dict[str, list[tuple[int, str]]] = {}
    for ability_index, ability_id in enumerate(ability_ids):
        prefix = f"ability:{ability_id}:"
        primary = ability_index == 0
        text_fields = ability_texts.get(ability_id, {})
        name = _actual_value(text_fields.get("tip") or text_fields.get("name"))
        description = _actual_value(
            text_fields.get("ubertip") or text_fields.get("description")
        )
        if name:
            fields[f"{prefix}name"] = name
            if primary:
                fields["name"] = name
        if description:
            fields[f"{prefix}description"] = description
            if primary:
                fields["description"] = description

        items = source_lookup.get(ability_id, [])
        source_items.extend(items)
        semantic_fields = _dynamic_script_rule_fields(items)
        button_cost = _button_state_resource_cost(text_fields.get("tip", ""))
        if button_cost:
            semantic_fields["resource_cost"] = button_cost
        if description:
            text_semantics = _dynamic_script_rule_fields(
                [{"dynamic_descriptions": [{"text": description}]}]
            )
            for field, value in text_semantics.items():
                existing = [item for item in semantic_fields.get(field, "").split("；") if item]
                for item in value.split("；"):
                    if item and item not in existing:
                        existing.append(item)
                semantic_fields[field] = "；".join(existing)
        for raw_key, raw_value in semantic_fields.items():
            _store_actual_field(fields, prefix, raw_key, raw_value, primary)
        for raw_key, raw_value in script_rule_fields.get(ability_id, {}).items():
            if raw_key.startswith("_"):
                continue
            _store_actual_field(fields, prefix, raw_key, raw_value, False)
            value = _actual_value(raw_value)
            if value:
                script_candidates.setdefault(raw_key, []).append(
                    (ability_index, value)
                )

        damage_rows = []
        for item in items:
            damage_rows.extend(parse_damage_rows(item))
        formulas: list[str] = []
        attack_types: list[str] = []
        damage_types: list[str] = []
        damage_ranges: list[str] = []
        for row in damage_rows:
            formula = row.get("formula", "")
            if formula and formula != UNKNOWN and "当前没有完整中文公式" not in formula:
                if formula not in formulas:
                    formulas.append(formula)
            attack_type = row.get("attack_type", "")
            if attack_type and attack_type != UNKNOWN and attack_type not in attack_types:
                attack_types.append(attack_type)
            damage_type = row.get("damage_type", "")
            if damage_type and damage_type != UNKNOWN and damage_type not in damage_types:
                damage_types.append(damage_type)
            range_value = row.get("range", "")
            if range_value and range_value != UNKNOWN and range_value not in damage_ranges:
                damage_ranges.append(range_value)
        if formulas:
            _store_actual_field(fields, prefix, "damage", "；".join(formulas), primary)
        if attack_types:
            _store_actual_field(
                fields, prefix, "attack_type", "、".join(attack_types), primary
            )
        if damage_types:
            _store_actual_field(
                fields, prefix, "damage_type", "、".join(damage_types), primary
            )
        if damage_ranges:
            _store_actual_field(fields, prefix, "range", "、".join(damage_ranges), primary)

        for item in items:
            for raw_key, raw_value in (item.get("damage_or_value_fields") or {}).items():
                if raw_key == "binding_summary":
                    continue
                value = _actual_value(raw_value)
                if value:
                    fields[f"{prefix}value.{raw_key}"] = value
                    if primary:
                        fields[f"value.{raw_key}"] = value
            raw_fields = item.get("raw_fields") or {}
            for source_name in ("AbilityData.slk", "war3map.w3a"):
                for raw_key, raw_value in (raw_fields.get(source_name) or {}).items():
                    if raw_key in {"alias", "code", "checkDep"}:
                        continue
                    value = _actual_value(raw_value)
                    if value:
                        fields.setdefault(f"{prefix}value.{raw_key}", value)
                        if primary:
                            fields.setdefault(f"value.{raw_key}", value)
        ability_raw_fields = ability_data.get(ability_id) or {}
        for raw_key, raw_value in ability_raw_fields.items():
            if raw_key in {"alias", "code", "checkDep"}:
                continue
            value = _actual_value(raw_value)
            if value:
                fields.setdefault(f"{prefix}value.{raw_key}", value)
                if primary:
                    fields.setdefault(f"value.{raw_key}", value)

        object_evidence = (
            _object_damage_evidence(ability_raw_fields, [description])
            if object_evidence_ids is None or ability_id in object_evidence_ids
            else {}
        )
        for field, value in object_evidence.items():
            if "来源冲突，需人工核对" in value:
                fields.pop(f"{prefix}{field}", None)
                if primary:
                    fields.pop(field, None)
            _store_actual_field(fields, prefix, field, value, primary)
            object_candidates.setdefault(field, []).append((ability_index, value))

        for field, value in (
            ("cooldown", _level_values(ability_raw_fields, ("Cool",), "秒")),
            ("resource_cost", _level_values(ability_raw_fields, ("Cost", "Mana"), "点魔法")),
            ("duration", _level_values(ability_raw_fields, ("Dur", "HeroDur"), "秒")),
            ("range", _level_values(ability_raw_fields, ("Rng", "Area"))),
            ("targets", _ability_targets(ability_raw_fields)),
        ):
            if value:
                normalized = (
                    f"对象目标过滤（不代表脚本伤害目标）：{clean_player_text(value)}"
                    if field == "targets" else value
                )
                _store_actual_field(fields, prefix, field, normalized, False)
                object_candidates.setdefault(field, []).append(
                    (ability_index, normalized)
                )

    if ability_ids and supplemental_descriptions:
        primary_prefix = f"ability:{ability_ids[0]}:"
        for description in supplemental_descriptions:
            semantics = _dynamic_script_rule_fields(
                [{"dynamic_descriptions": [{"text": description}]}]
            )
            for field, value in semantics.items():
                _store_actual_field(fields, primary_prefix, field, value, True)

    script_resolved_fields: set[str] = set()
    for field, candidates in script_candidates.items():
        authoritative = field in {"damage", "attack_type", "damage_type", "range"}
        if _actual_value(fields.get(field)) and not authoritative:
            continue
        learned_values = [value for index, value in candidates if index > 0]
        source_values = learned_values or [value for _index, value in candidates]
        values: list[str] = []
        for value in source_values:
            if value and value not in values:
                values.append(value)
        if values:
            if field == "damage" and object_evidence_ids and "Awrg" in object_evidence_ids:
                linked_parts = [
                    part
                    for value in values
                    for part in value.split("；")
                    if part
                ]
                normal = next((part for part in linked_parts if "250" in part), "")
                special = next((part for part in linked_parts if "500" in part), "")
                if normal and special:
                    values = [f"普通等级：{normal}", f"特殊等级：{special}"]
            fields[field] = "；".join(values)
            script_resolved_fields.add(field)

    for field, candidates in object_candidates.items():
        if field in script_resolved_fields:
            continue
        # A secondary native ability is a component, not the main skill's formula.
        if field == "damage" and ability_ids and all(index > 0 for index, _value in candidates):
            primary_damage = _actual_value(fields.get(f"ability:{ability_ids[0]}:damage"))
            if primary_damage:
                fields[field] = primary_damage
                continue
        if _actual_value(fields.get(field)) and field not in {"damage", "probability"}:
            continue
        if field in {"damage", "probability"}:
            source_values = [value for _index, value in candidates]
        else:
            learned_values = [value for index, value in candidates if index > 0]
            source_values = learned_values or [value for _index, value in candidates]
        values: list[str] = []
        for value in source_values:
            if value and value not in values:
                values.append(value)
        if values:
            fields[field] = "；".join(values)

    related_unit_ids: list[str] = []
    for ability_id in ability_ids:
        for unit_id in script_rule_fields.get(ability_id, {}).get(
            "_related_unit_ids", []
        ):
            if unit_id and unit_id not in related_unit_ids:
                related_unit_ids.append(unit_id)
    explicit_summon_text = "；".join(
        [
            *(
                str(ability_texts.get(ability_id, {}).get(key, ""))
                for ability_id in ability_ids
                for key in ("tip", "name", "ubertip", "description")
            ),
            *(supplemental_descriptions or []),
        ]
    )
    promote_related_combat = bool(
        re.search(
            r"召唤|创建(?:一个|单位)|分身|幻象|飞虫|飞鸟|水元素|元神|凤凰|守卫|宠物|宝宝|"
            r"初始攻击力|具有[^。；]{0,24}攻击力",
            explicit_summon_text,
        )
    )
    if not related_unit_ids and re.search(r"召唤|创建(?:一个|单位)", explicit_summon_text):
        for ability_id in ability_ids:
            for raw_key, raw_value in (ability_data.get(ability_id) or {}).items():
                if not re.fullmatch(r"UnitID\d+", str(raw_key)):
                    continue
                unit_id = _actual_value(raw_value)
                if unit_id and unit_id != "_" and unit_id not in related_unit_ids:
                    related_unit_ids.append(unit_id)

    related_damage: list[str] = []
    related_types: list[str] = []
    related_ranges: list[str] = []
    for unit_id in related_unit_ids:
        related_fields = _related_unit_actual_fields(
            unit_id, unit_catalog or {}, ability_texts
        )
        for key, value in related_fields.items():
            fields[f"related_unit:{unit_id}:{key}"] = value
        attack = related_fields.get("unit.attack", "")
        attack_type = related_fields.get("unit.attack_type", "")
        attack_range = related_fields.get("unit.attack_range", "")
        if attack and attack not in related_damage:
            related_damage.append(attack)
        if attack_type and attack_type not in related_types:
            related_types.append(attack_type)
        if attack_range:
            candidate = f"召唤单位攻击范围{attack_range}"
            if candidate not in related_ranges:
                related_ranges.append(candidate)
        for key, value in related_fields.items():
            if re.fullmatch(r"ability:[^:]+:range", key) and value:
                candidate = f"召唤技能范围{value}"
                if candidate not in related_ranges:
                    related_ranges.append(candidate)
    if promote_related_combat and "damage" not in fields and related_damage:
        fields["damage"] = "；".join(
            f"召唤单位攻击力{value}" for value in related_damage
        )
    if promote_related_combat and "damage_type" not in fields and related_types:
        fields["damage_type"] = "、".join(related_types)
    if promote_related_combat and "range" not in fields and related_ranges:
        flattened_ranges: list[str] = []
        for value in related_ranges:
            for part in (item.strip() for item in value.split("；")):
                if part and part not in flattened_ranges:
                    flattened_ranges.append(part)
        fields["range"] = "；".join(flattened_ranges)

    fingerprint = _script_fingerprint(source_items)
    if fingerprint:
        fields["script.fingerprint"] = fingerprint
    return dict(sorted(fields.items()))


def _created_hero_unit_ids(
    function: dict[str, Any] | None, call_specs: dict[str, int]
) -> list[str]:
    if not function:
        return []
    result: list[str] = []
    for row in function.get("lines", []):
        for unit_id in _created_unit_ids_from_line(
            str(row.get("text", "")), call_specs
        ):
            if unit_id.startswith("H") and unit_id not in result:
                result.append(unit_id)
    return result


def _hero_tower_ids_in_condition(function: dict[str, Any] | None) -> list[str]:
    result: list[str] = []
    for row in (function or {}).get("lines", []):
        text = str(row.get("text", ""))
        if "GetUnitTypeId(" not in text:
            continue
        for literal in re.findall(r"\$[0-9A-Fa-f]{8}", text):
            unit_id = _rawcode_from_jass_literal(literal)
            if unit_id.startswith("h") and unit_id not in result:
                result.append(unit_id)
    return result


def _build_hero_combat_unit_map(script_text: str) -> dict[str, list[str]]:
    functions = _jass_functions(script_text)
    unit_creation_call_specs = _unit_creation_call_specs(functions)
    result: dict[str, list[str]] = {}

    def add(base_unit_ids: list[str], hero_unit_ids: list[str]) -> None:
        for base_unit_id in base_unit_ids:
            values = result.setdefault(base_unit_id, [])
            for hero_unit_id in hero_unit_ids:
                if hero_unit_id not in values:
                    values.append(hero_unit_id)

    # 地图有两种写法：条件和创建动作在同一函数，或经触发器注册分开。
    for function in functions.values():
        add(
            _hero_tower_ids_in_condition(function),
            _created_hero_unit_ids(function, unit_creation_call_specs),
        )

        registrations: dict[str, dict[str, Any]] = {}
        for row in function.get("lines", []):
            text = str(row.get("text", ""))
            condition_match = re.search(
                r"TriggerAddCondition\(\s*([A-Za-z0-9_]+)\s*,\s*"
                r"Condition\(function\s+([A-Za-z0-9_]+)\)\)",
                text,
            )
            if condition_match:
                registrations.setdefault(condition_match.group(1), {})[
                    "condition"
                ] = condition_match.group(2)
            action_match = re.search(
                r"TriggerAddAction\(\s*([A-Za-z0-9_]+)\s*,\s*"
                r"function\s+([A-Za-z0-9_]+)\s*\)",
                text,
            )
            if action_match:
                registrations.setdefault(action_match.group(1), {}).setdefault(
                    "actions", []
                ).append(action_match.group(2))

        for registration in registrations.values():
            condition = functions.get(str(registration.get("condition", "")))
            base_unit_ids = _hero_tower_ids_in_condition(condition)
            for action_name in registration.get("actions", []):
                add(
                    base_unit_ids,
                    _created_hero_unit_ids(
                        functions.get(action_name), unit_creation_call_specs
                    ),
                )

    return {key: value for key, value in result.items() if value}


def _merge_effective_ability_rows(
    ability_data: dict[str, dict[str, str]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
) -> dict[str, dict[str, str]]:
    """合并基础继承值、SLK 和 W3A，得到每个版本真实有效的对象字段。"""

    merged: dict[str, dict[str, str]] = {}
    native = json.loads((ROOT / "tools" / "data" / "native-ability-defaults.json").read_text(encoding="utf-8"))
    for ability_id, custom_row in ability_data.items():
        base_code = custom_row.get("code", "")
        inherited = deepcopy(PLAYER_BASE_ABILITY_DEFAULTS.get(base_code, {}))
        native_row = native["abilities"].get(ability_id, {})
        row = {key: value for key, value in native_row.items() if value not in {"", "-", "_"}}
        row.update(inherited)
        row.update(custom_row)
        try:
            level_count = max(1, int(float(row.get("levels", "1"))))
        except ValueError:
            level_count = 1

        for key, value in inherited.items():
            match = re.fullmatch(r"(.+?)(\d+)", key)
            if not match:
                continue
            prefix = match.group(1)
            for level in range(1, level_count + 1):
                row.setdefault(f"{prefix}{level}", value)

        for field, changes in w3a_mods.get(ability_id, {}).items():
            prefix = PLAYER_W3A_FIELD_PREFIX.get(field) or native["fieldPrefixes"].get(field)
            if not prefix:
                continue
            for change in changes:
                level = str(change.get("level", "")).strip()
                value = str(change.get("value", ""))
                if level and value != "":
                    row[f"{prefix}{level}"] = value
        merged[ability_id] = row
    return merged


def load_unit_catalog(current_dir: Path) -> dict[str, Any]:
    analyzer = load_map_analyzer()
    raw_dir = Path(current_dir) / "raw"
    script_path = raw_dir / "war3map.j"
    script_text = (
        script_path.read_text(encoding="utf-8", errors="replace")
        if script_path.exists()
        else ""
    )
    ability_data = analyzer.parse_slk(raw_dir / "Units__AbilityData.slk")
    return {
        "analyzer": analyzer,
        "ui": analyzer.parse_slk(raw_dir / "Units__UnitUI.slk"),
        "balance": analyzer.parse_slk(raw_dir / "Units__UnitBalance.slk"),
        "weapons": analyzer.parse_slk(raw_dir / "Units__UnitWeapons.slk"),
        "unit_abilities": analyzer.parse_slk(raw_dir / "Units__UnitAbilities.slk"),
        "ability_data": _merge_effective_ability_rows(
            ability_data,
            parse_w3a_ability_mods(analyzer, raw_dir),
        ),
        "strings": analyzer.merge_txt_sections(
            sorted(raw_dir.glob("Units__*UnitStrings.txt"))
        ),
        "hero_combat_units": _build_hero_combat_unit_map(script_text),
        "script_text": script_text,
    }


def _unit_strings(unit_id: str, catalog: dict[str, Any]) -> dict[str, str]:
    strings = catalog["strings"]
    if unit_id in strings:
        return strings[unit_id]
    name_key = catalog["ui"].get(unit_id, {}).get("name", "")
    return strings.get(name_key, {})


def _upgrade_form_ids(base_unit_id: str, catalog: dict[str, Any]) -> list[str]:
    queue = [base_unit_id]
    seen: set[str] = set()
    result: list[str] = []
    while queue:
        unit_id = queue.pop(0).strip()
        if not unit_id or unit_id in seen:
            continue
        seen.add(unit_id)
        result.append(unit_id)
        upgrades = _unit_strings(unit_id, catalog).get("Upgrade", "")
        queue.extend(item.strip() for item in upgrades.split(",") if item.strip())
    return result


def _comparison_form_ids(base_unit_id: str, catalog: dict[str, Any]) -> list[str]:
    forms = _upgrade_form_ids(base_unit_id, catalog)
    if len(forms) <= 1:
        return forms
    leaves = [
        unit_id
        for unit_id in forms[1:]
        if not _unit_strings(unit_id, catalog).get("Upgrade", "").strip()
    ]
    return [base_unit_id, *leaves]


def _hero_combat_unit_ids(base_unit_id: str, catalog: dict[str, Any]) -> list[str]:
    return list((catalog.get("hero_combat_units") or {}).get(base_unit_id, []))


def _hero_primary_unit_id(base_unit_id: str, catalog: dict[str, Any]) -> str:
    unit_ids = _hero_combat_unit_ids(base_unit_id, catalog)
    return unit_ids[-1] if unit_ids else ""


def _hero_primary_attack_interval(
    base_unit_id: str, catalog: dict[str, Any]
) -> str:
    unit_id = _hero_primary_unit_id(base_unit_id, catalog)
    if not unit_id:
        return ""
    row = catalog["analyzer"].unit_data_row(
        unit_id,
        catalog.get("ui") or {},
        catalog.get("balance") or {},
        catalog.get("weapons") or {},
        catalog.get("strings") or {},
    )
    return _actual_value(row.get("攻击间隔"))


def _max_form_ability_ids(base_unit_id: str, catalog: dict[str, Any]) -> list[str]:
    unit_abilities = catalog.get("unit_abilities") or {}
    base_ids = {
        item.strip()
        for item in unit_abilities.get(base_unit_id, {}).get("abilList", "").split(",")
        if item.strip() and item.strip() != "_"
    }
    result: list[str] = []
    for unit_id in _comparison_form_ids(base_unit_id, catalog)[1:]:
        for ability_id in unit_abilities.get(unit_id, {}).get("abilList", "").split(","):
            ability_id = ability_id.strip()
            if (
                not ability_id.startswith("A")
                or ability_id in base_ids
                or ability_id in BUILDER_CONTROL_ABILITY_IDS
            ):
                continue
            if ability_id not in result:
                result.append(ability_id)
    return result


def _weapon_groups(unit_id: str, catalog: dict[str, Any]) -> list[dict[str, str]]:
    analyzer = catalog["analyzer"]
    weapon = catalog["weapons"].get(unit_id, {})
    groups: dict[tuple[str, ...], dict[str, str]] = {}
    for slot in analyzer.visible_attack_slots(weapon):
        attack = analyzer.calc_damage_range_for_slot(weapon, slot)
        if not attack:
            continue
        values = {
            "attack": attack,
            "attack_type": analyzer.attack_type_text(weapon, slot),
            "attack_interval": analyzer.to_int_text(weapon.get(f"cool{slot}", "")),
            "attack_range": analyzer.to_int_text(weapon.get(f"rangeN{slot}", "")),
            "weapon_type": weapon.get(f"weapTp{slot}", ""),
            "targets": weapon.get(f"targs{slot}", ""),
        }
        marker = tuple(values[key] for key in sorted(values))
        groups.setdefault(marker, {"slot": str(slot), **values})
    return list(groups.values())


def _store_weapon_fields(
    fields: dict[str, str], prefix: str, groups: list[dict[str, str]]
) -> None:
    if len(groups) == 1:
        group = groups[0]
        for key in (
            "attack",
            "attack_type",
            "attack_interval",
            "attack_range",
            "weapon_type",
            "targets",
        ):
            value = _actual_value(group.get(key))
            if value:
                fields[f"{prefix}{key}"] = value
        return

    for group in groups:
        weapon_prefix = f"{prefix}weapon:{group['slot']}:"
        for key in (
            "attack",
            "attack_type",
            "attack_interval",
            "attack_range",
            "weapon_type",
            "targets",
        ):
            value = _actual_value(group.get(key))
            if value:
                fields[f"{weapon_prefix}{key}"] = value


def _related_unit_actual_fields(
    unit_id: str,
    catalog: dict[str, Any],
    ability_texts: dict[str, dict[str, Any]],
) -> dict[str, str]:
    if not catalog or unit_id not in (catalog.get("weapons") or {}) and unit_id not in (
        catalog.get("balance") or {}
    ):
        return {}
    analyzer = catalog["analyzer"]
    row = analyzer.unit_data_row(
        unit_id,
        catalog.get("ui") or {},
        catalog.get("balance") or {},
        catalog.get("weapons") or {},
        catalog.get("strings") or {},
    )
    strings = _unit_strings(unit_id, catalog)
    fields: dict[str, str] = {}
    for key, raw_value in {
        "unit.name": row.get("名称") or strings.get("Name"),
        "unit.life": row.get("生命"),
        "unit.armor": row.get("护甲值"),
        "unit.description": strings.get("Ubertip"),
    }.items():
        value = clean_player_text(raw_value)
        if value:
            fields[key] = value
    _store_weapon_fields(fields, "unit.", _weapon_groups(unit_id, catalog))

    ability_ids = [
        item.strip()
        for item in (catalog.get("unit_abilities") or {})
        .get(unit_id, {})
        .get("abilList", "")
        .split(",")
        if item.strip().startswith("A")
    ]
    for ability_id in ability_ids:
        prefix = f"ability:{ability_id}:"
        text_fields = ability_texts.get(ability_id) or {}
        name = clean_player_text(text_fields.get("tip") or text_fields.get("name"))
        description = clean_player_text(
            text_fields.get("ubertip") or text_fields.get("description")
        )
        if name:
            fields[f"{prefix}name"] = name
        if description:
            fields[f"{prefix}description"] = description
        raw_fields = (catalog.get("ability_data") or {}).get(ability_id) or {}
        for raw_key, raw_value in raw_fields.items():
            if raw_key in {"alias", "code", "checkDep"}:
                continue
            value = _actual_value(raw_value)
            if value:
                fields[f"{prefix}value.{raw_key}"] = value
        ranges = "；".join(
            value
            for value in (
                _level_values(raw_fields, ("Rng",)),
                _level_values(raw_fields, ("Area",)),
            )
            if value
        )
        if ranges:
            fields[f"{prefix}range"] = (
                ranges.removeprefix("一级 ") if "；" not in ranges else ranges
            )
    return dict(sorted(fields.items()))


def _actual_unit_form_fields(
    base_unit_id: str, category: str, catalog: dict[str, Any]
) -> dict[str, str]:
    analyzer = catalog["analyzer"]
    fields: dict[str, str] = {}
    if category == "hero":
        # 最后一个创建分支是地图脚本的普通形态；此前分支作为特殊形态保留。
        form_ids = _hero_combat_unit_ids(base_unit_id, catalog)[:-1]
    else:
        form_ids = _comparison_form_ids(base_unit_id, catalog)

    for index, unit_id in enumerate(form_ids):
        groups = _weapon_groups(unit_id, catalog)
        if category != "hero" and index == 0:
            # 初始形态已有统一本体字段；这里只补充多武器数据，避免漏掉第二种真实攻击。
            if len(groups) > 1:
                _store_weapon_fields(fields, "unit.", groups)
            continue

        row = analyzer.unit_data_row(
            unit_id,
            catalog["ui"],
            catalog["balance"],
            catalog["weapons"],
            catalog["strings"],
        )
        prefix = f"unit.form:{unit_id}:"
        values = {
            "name": row.get("名称", ""),
            "cost": catalog["balance"].get(unit_id, {}).get("goldcost", ""),
            "life": row.get("生命", ""),
            "armor": row.get("护甲值", ""),
            "movement": row.get("移动速度", ""),
            "description": _unit_strings(unit_id, catalog).get("Ubertip", ""),
        }
        if category == "hero":
            values["attack_interval"] = row.get("攻击间隔", "")
        for key, raw_value in values.items():
            value = _actual_value(raw_value)
            if value:
                fields[f"{prefix}{key}"] = value
        _store_weapon_fields(fields, prefix, groups)
    return fields


def _actual_base_unit_fields(
    tower: dict[str, Any], category: str, catalog: dict[str, Any]
) -> dict[str, str]:
    unit_id = str(tower.get("tower_id", ""))
    analyzer = catalog["analyzer"]
    row = analyzer.unit_data_row(
        unit_id,
        catalog["ui"],
        catalog["balance"],
        catalog["weapons"],
        catalog["strings"],
    )
    balance = catalog["balance"].get(unit_id, {})
    strings = _unit_strings(unit_id, catalog)
    fields = {
        "tower.name": _actual_value(tower.get("tower_name")),
        "tower.type": "英雄塔" if category == "hero" else "成长塔",
        "tower.level": _actual_value(balance.get("level")),
        "tower.cost": _actual_value(balance.get("goldcost")),
        "unit.life": _actual_value(row.get("生命")),
        "unit.armor": _actual_value(row.get("护甲值")),
        "unit.attack": _actual_value(row.get("攻击力")),
        "unit.attack_type": _actual_value(row.get("攻击类型")),
        "unit.attack_interval": _actual_value(row.get("攻击间隔")),
        "unit.attack_range": _actual_value(row.get("攻击范围")),
        "unit.weapon_type": _actual_value(row.get("武器类型")),
        "unit.movement": _actual_value(row.get("移动速度")),
        "tower.description": _actual_value(strings.get("Ubertip")),
    }
    if category == "hero":
        actual_interval = _hero_primary_attack_interval(unit_id, catalog)
        if actual_interval:
            fields["unit.attack_interval"] = actual_interval
    return {key: value for key, value in fields.items() if value != ""}


def _actual_tower_evidence(
    tower: dict[str, Any],
    category: str,
    structured_skills: list[dict[str, Any]],
    ability_texts: dict[str, dict[str, str]],
    unit_catalog: dict[str, Any],
    script_rule_fields: dict[str, dict[str, str]],
    profile: dict[str, Any] | None = None,
    raw_skills: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    profile = profile or {}
    tower_fields = _actual_base_unit_fields(tower, category, unit_catalog)
    tower_fields.update(
        _actual_unit_form_fields(str(tower.get("tower_id", "")), category, unit_catalog)
    )
    tower_fields = {key: value for key, value in tower_fields.items() if value != ""}

    source_lookup = _ability_source_lookup(tower, profile)
    groups = (
        _hero_skill_source_groups(tower, profile)
        if category == "hero"
        else {
            str(skill.get("skill_key", "")): list(
                skill.get("_ability_ids") or [str(skill.get("skill_key", ""))]
            )
            for skill in raw_skills or []
            if str(skill.get("skill_key", "")).strip()
        }
    )
    skills: list[dict[str, Any]] = []
    for skill in structured_skills:
        skill_key = str(skill.get("skill_key", "")).strip()
        if not skill_key:
            continue
        source_ids = list(groups.get(skill_key, [skill_key]))
        object_evidence_ids = set(source_ids)
        for source_id in tuple(source_ids):
            for linked_id in SCRIPT_EVIDENCE_LINKS.get(source_id, ()):
                if linked_id not in source_ids:
                    source_ids.append(linked_id)
        fields = _actual_skill_fields(
            source_ids,
            source_lookup,
            ability_texts,
            unit_catalog.get("ability_data") or {},
            script_rule_fields,
            supplemental_descriptions=[
                str(skill.get("name") or ""),
                *(skill.get("descriptions") or []),
            ],
            unit_catalog=unit_catalog,
            object_evidence_ids=object_evidence_ids,
        )
        resolved_damage = script_rule_fields.get(skill_key, {}).get('_resolved_damage')
        if resolved_damage:
            fields['damage'] = resolved_damage
            for field_key in list(fields):
                if field_key.startswith('ability:') and field_key.endswith(':damage'):
                    fields[field_key] = resolved_damage
        # Override only explicitly reviewed fields on this exact script. Keep
        # descriptions and their raw facts for source review.
        for key, value in script_rule_fields.get(skill_key, {}).get('_reviewed_fields', {}).items():
            fields[key] = value
            for field_key in list(fields):
                if field_key.startswith('ability:') and field_key.endswith(':' + key):
                    fields[field_key] = value
        for detail_key, detail in (skill.get("comparison_detail_fields") or {}).items():
            detail_key = str(detail_key).strip()
            detail_value = _actual_value(detail)
            if detail_key and detail_value:
                prefix = str(skill.get("comparison_detail_prefix") or "family_summon")
                fields[f"{prefix}:{detail_key}"] = detail_value
        skills.append(
            {
                "skill_key": skill_key,
                "name": skill.get("name") or UNKNOWN,
                "fields": fields,
                "field_origins": {
                    key: ('reviewed_script' if key in script_rule_fields.get(skill_key, {}).get('_reviewed_fields', {})
                          or key == 'damage' and resolved_damage else
                          'map_text' if key == 'description' or key.endswith(':description') else
                          'description_projection' if (key == 'effect' or key.endswith(':effect')) and not any(script_rule_fields.get(aid, {}).get('effect') for aid in source_ids) else
                          'engine_field' if key.startswith('value.') or ':value.' in key else
                          'unclassified')
                    for key in fields
                },
                "formula_coverage": script_rule_fields.get(skill_key, {}).get('_formula_coverage'),
                "mechanism_contract": build_contract(source_ids, unit_catalog.get("skill_mechanisms") or {}),
                "sources": _actual_skill_source_refs(
                    source_ids,
                    source_lookup,
                    ability_texts,
                    unit_catalog.get("ability_data") or {},
                    script_rule_fields,
                ),
            }
        )
    runtime_functions = list(dict.fromkeys(
        name for skill in skills
        for name in script_rule_fields.get(skill["skill_key"], {}).get("_execution_functions", [])
    ))
    return {
        "tower_key": str(tower.get("tower_id", "")),
        "tower_name": tower.get("tower_name") or UNKNOWN,
        "fields": dict(sorted(tower_fields.items())),
        "skills": skills,
        "runtime_mechanisms": [
            item for name in runtime_functions
            for item in (unit_catalog.get("skill_mechanisms") or {}).get(f"runtime:{name}", [])
        ],
    }


ACTUAL_SKILL_FIELDS = (
    "effect",
    "damage",
    "damage_type",
    "cooldown",
    "range",
    "probability",
    "trigger",
    "duration",
    "resource_cost",
    "targets",
)

ACTUAL_SKILL_FIELD_LABELS = {
    "effect": "技能效果",
    "damage": "伤害数值",
    "damage_type": "伤害类型",
    "cooldown": "冷却时间",
    "range": "作用范围",
    "probability": "触发概率",
    "trigger": "触发条件",
    "duration": "持续时间",
    "resource_cost": "资源消耗",
    "targets": "作用目标",
}


def _missing_field_review_note(field: str) -> str:
    label = ACTUAL_SKILL_FIELD_LABELS.get(field, field)
    return f"未解析到地图来源中的“{label}”实际值；当前技能说明仅证明该字段应存在，不能据此猜测数值。"


def expected_actual_fields(descriptions: list[str]) -> list[str]:
    text = "；".join(clean_player_text(item) for item in descriptions if clean_player_text(item))
    expected: set[str] = set()
    if re.search(
        r"(?:造成|给予|伤害为)[^。；]{0,90}伤害|"
        r"每次[^。；]{0,35}(?:造成|给予|附加)[^。；]{0,60}伤害|"
        r"每(?:道|个|秒)[^。；]{0,35}伤害|"
        r"\[(?=[^\]]*(?:\d|力量|敏捷|智力|属性|攻击力|魔法值|技能等级))"
        r"[^\]]+\][^。；]{0,35}伤害|"
        r"初始攻击力|具有\s*\[?[0-9.]+\]?\s*点?.*?攻击力|"
        r"造成(?:与)?[\u4e00-\u9fff]{1,8}(?:同等|相同|[0-9.]+%)的?伤害|"
        r"基础(?:伤害|攻击力)[0-9.]+%",
        text,
    ):
        expected.add("damage")
    if re.search(
        r"(?:普通|穿刺|魔法|混乱|通用|强化|英雄)(?:攻击|(?:无视护甲)?伤害)|"
        r"无视护甲(?:[^。；]{0,12}伤害)?",
        text,
    ):
        expected.add("damage_type")
    if re.search(
        r"冷却(?:时间)?[^。；]{0,18}\d+(?:\.\d+)?\s*秒|\bCD\s*\d+(?:\.\d+)?\s*秒?",
        text,
        flags=re.IGNORECASE,
    ):
        expected.add("cooldown")
    if re.search(
        r"\d+(?:\.\d+)?\s*(?:攻击)?范围|"
        r"(?:范围|距离|半径)(?:为|[:：])?\s*\d+(?:\.\d+)?|"
        r"(?:攻击范围|技能范围)",
        text,
    ):
        expected.add("range")
    if re.search(
        r"(?:\d+(?:\.\d+)?\s*%|\[[^\]]+\]\s*%)"
        r"[^。；]{0,18}(?:几率|机率|概率)|"
        r"(?:几率|机率|概率)[^。；]{0,18}"
        r"(?:\d+(?:\.\d+)?\s*%|\[[^\]]+\]\s*%)",
        text,
    ):
        expected.add("probability")
    if re.search(
        r"每攻击|攻击[^。；]{0,18}时|攻击敌人|每隔|每\d+次|"
        r"杀死[^。；]{0,18}(?:时|后)|击杀|受到[^。；]{0,18}时|"
        r"释放[^。；]{0,18}时|施放[^。；]{0,18}时|生命[^。；]{0,18}(?:低于|少于)",
        text,
    ):
        expected.add("trigger")
    if re.search(
        r"持续(?:时间)?[^。；]{0,12}\d+(?:\.\d+)?\s*(?:秒|波|次)|"
        r"(?:眩晕|晕眩|减速|沉默|定身|禁锢|无敌)[^。；]{0,18}\d+(?:\.\d+)?\s*秒",
        text,
    ):
        expected.add("duration")
    if re.search(r"(?:消耗|需要消耗)[^。；]{0,30}(?:魔法|金币|木材|力量|敏捷|智力)", text):
        expected.add("resource_cost")
    if re.search(
        r"作用目标|目标为|地面敌人|空中敌人|地面单位|空中单位|"
        r"只对[^。；]{0,18}(?:敌人|友军|建筑|树木)|攻击\s*\d+\s*个敌人",
        text,
    ):
        expected.add("targets")
    if re.search(
        r"增加|减少|扣除|削减|提升|降低|切换|召唤|晕眩|减速|传送|遣返|弹射|"
        r"吸收|复制|偷取|重置|锁定|变身|获得|失效",
        text,
    ):
        expected.add("effect")
    return [field for field in ACTUAL_SKILL_FIELDS if field in expected]


def _semantic_value(fields: dict[str, str], field: str) -> str:
    direct = _actual_value(fields.get(field))
    if direct:
        return direct
    values: list[str] = []
    suffix = f":{field}"
    for key, raw_value in fields.items():
        if not key.startswith("ability:") or not key.endswith(suffix):
            continue
        value = _actual_value(raw_value)
        if value and value not in values:
            values.append(value)
    return "；".join(values) or UNKNOWN


def _ability_records(fields: dict[str, str]) -> list[dict[str, Any]]:
    grouped: dict[str, dict[str, str]] = {}
    for key, value in fields.items():
        match = re.match(r"^ability:([^:]+):(.+)$", key)
        if not match:
            continue
        grouped.setdefault(match.group(1), {})[match.group(2)] = value
    records: list[dict[str, Any]] = []
    for ability_id, ability_fields in grouped.items():
        actual_data = {
            field: _semantic_value(ability_fields, field)
            for field in ACTUAL_SKILL_FIELDS
        }
        records.append(
            {
                "ability_id": ability_id,
                "name": _actual_value(ability_fields.get("name")) or UNKNOWN,
                "description": _actual_value(ability_fields.get("description")) or UNKNOWN,
                "actual_data": actual_data,
                "raw_values": {
                    key.removeprefix("value."): value
                    for key, value in sorted(ability_fields.items())
                    if key.startswith("value.")
                },
            }
        )
    return records


def _related_unit_records(fields: dict[str, str]) -> list[dict[str, Any]]:
    grouped: dict[str, dict[str, str]] = {}
    for key, value in fields.items():
        match = re.match(r"^related_unit:([^:]+):(.+)$", key)
        if not match:
            continue
        grouped.setdefault(match.group(1), {})[match.group(2)] = value
    return [
        {
            "unit_id": unit_id,
            "name": actual_fields.get("unit.name") or UNKNOWN,
            "actual_fields": dict(sorted(actual_fields.items())),
        }
        for unit_id, actual_fields in sorted(grouped.items())
    ]


def _tower_database_module(
    map_sha256: str,
    category: str,
    profile: dict[str, Any],
    evidence: dict[str, Any],
    map_version: str = "",
) -> dict[str, Any]:
    evidence_skills = {
        str(item.get("skill_key", "")): item for item in evidence.get("skills") or []
    }
    skills: list[dict[str, Any]] = []
    for profile_skill in profile.get("skills") or []:
        skill_key = str(profile_skill.get("skill_key", ""))
        actual = evidence_skills.get(skill_key, {"fields": {}})
        fields = actual.get("fields") or {}
        actual_data = {
            field: _semantic_value(fields, field)
            for field in ACTUAL_SKILL_FIELDS
        }
        expected_fields = expected_actual_fields(
            [
                str(profile_skill.get("name") or ""),
                *(profile_skill.get("descriptions") or []),
            ]
        )
        missing_fields = [
            field for field in expected_fields if actual_data.get(field) == UNKNOWN
        ]
        review_notes = [
            value
            for value in actual_data.values()
            if "来源冲突，需人工核对" in str(value)
        ]
        review_notes.extend(_missing_field_review_note(field) for field in missing_fields)
        record = {
            "skill_id": skill_key,
            "name": fields.get('name') if actual.get('field_origins', {}).get('name') == 'reviewed_script' else profile_skill.get("name") or actual.get("name") or UNKNOWN,
            "related_names": profile_skill.get("related_names") or [],
            "summary_lines": profile_skill.get("summary_lines") or [],
            "descriptions": profile_skill.get("descriptions") or [],
            "player_levels": profile_skill.get("levels") or [],
            "actual_data": actual_data,
            "expected_fields": expected_fields,
            "unresolved_fields": missing_fields,
            "review_notes": review_notes,
            "needs_manual_review": bool(missing_fields or review_notes),
            "abilities": _ability_records(fields),
            "related_units": _related_unit_records(fields),
            "sources": actual.get("sources") or [],
            "comparison_fields": dict(sorted(fields.items())),
            "field_origins": actual.get('field_origins') or {},
            "mechanism_contract": actual.get("mechanism_contract") or {"schemaVersion": 1, "roles": ["unclassified"], "mechanisms": [], "coverage": "unresolved"},
        }
        for ability in record["abilities"]:
            raw = ability.get("raw_values") or {}
            rendered = _level_values(raw, ("Cool",), "秒")
            raw_cool = {k: v for k, v in raw.items() if re.fullmatch(r'Cool\d+', k)}
            uniform_cool = (bool(raw_cool) and all(re.fullmatch(r'[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?', str(v)) for v in raw_cool.values())
                            and len({float(v) for v in raw_cool.values()}) == 1
                            and clean_player_text(record['actual_data'].get('cooldown')) == format(float(next(iter(raw_cool.values()))), 'g') + '秒')
            if rendered and (rendered == record["actual_data"].get("cooldown") or uniform_cool):
                record.setdefault("field_lineage", {})["cooldown"] = {
                    "role": "aggregate", "proof": "bound_engine_level_values_renderer",
                    "abilityId": ability["ability_id"],
                    "engineFields": sorted(k for k in raw if re.fullmatch(r"Cool\d+", k)),
                }
                record['field_origins']['cooldown'] = 'engine_field'
        if profile_skill.get("detail_rows"):
            record["detail_rows"] = profile_skill["detail_rows"]
        if profile_skill.get("five_element_branches"):
            record["five_element_branches"] = profile_skill["five_element_branches"]
        # Keep extracted fragments as evidence; never elevate a legacy template
        # candidate or partial formula to a source-certified complete damage.
        from verified_tower_damage_text import UNRESOLVED_SKILLS
        formula_coverage = actual.get("formula_coverage") or {}
        if formula_coverage:
            record["formula_coverage"] = formula_coverage
        bounded_review = (formula_coverage.get('status') == 'bounded'
                          and formula_coverage.get('mapSha256') == map_sha256
                          and formula_coverage.get('towerId') == profile.get('tower_id'))
        if bounded_review:
            record['review_notes'].append('已核实此版本局部脚本的伤害调用数值；完整上游状态、原生命中与护甲结算仍需核实。')
            record['needs_manual_review'] = True
        if (skill_key in UNRESOLVED_SKILLS and not bounded_review) or formula_coverage.get("status") == "unsupported":
            record["damage_fragments"] = record["actual_data"].get("damage")
            record["formula_coverage"] = {"status": "unsupported", "reason": "complete_local_formula_proof_missing"}
            pending = "无法确认完整伤害公式（证据不足，需人工核对）"
            record["actual_data"]["damage"] = pending
            record["comparison_fields"]["damage"] = pending
            for ability in record["abilities"]:
                if ability.get("ability_id") == skill_key:
                    ability["actual_data"]["damage"] = pending
            if "damage" not in record["unresolved_fields"]:
                record["unresolved_fields"].append("damage")
            record["review_notes"].append(pending)
            record["needs_manual_review"] = True
        apply_source_decisions(
            record,
            str(profile.get("tower_id", "")),
            map_sha256,
            _object_damage_evidence,
            map_version,
        )
        skills.append(record)
    return {
        "schema_version": 2,
        "map_sha256": map_sha256,
        "category": category,
        "tower": {
            "tower_id": profile.get("tower_id") or evidence.get("tower_key") or "",
            "tower_name": profile.get("tower_name") or evidence.get("tower_name") or UNKNOWN,
            "tower_type": profile.get("tower_type")
            or ("英雄塔" if category == "hero" else "成长塔"),
            "stats": profile.get("stats") or {},
            "actual_fields": dict(sorted((evidence.get("fields") or {}).items())),
            "runtime_mechanisms": evidence.get("runtime_mechanisms") or [],
        },
        "skills": skills,
    }


def write_tower_database(
    output_root: Path,
    map_sha256: str,
    hero_profiles: list[dict[str, Any]],
    growth_profiles: list[dict[str, Any]],
    hero_evidence: list[dict[str, Any]],
    growth_evidence: list[dict[str, Any]],
    classified_profiles: list[dict[str, Any]] | None = None,
    classified_evidence: list[dict[str, Any]] | None = None,
    map_version: str = "",
    system_rules: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    output_root = Path(output_root)
    hero_dir = output_root / "hero_towers"
    growth_dir = output_root / "growth_towers"
    classified_dir = output_root / "classified_towers"
    hero_dir.mkdir(parents=True, exist_ok=True)
    growth_dir.mkdir(parents=True, exist_ok=True)
    classified_dir.mkdir(parents=True, exist_ok=True)
    index: dict[str, Any] = {
        "schema_version": 2,
        "map_sha256": map_sha256,
        "hero_towers": [],
        "growth_towers": [],
        "classified_towers": [],
        "system_rules": [],
    }

    for category, profiles, evidence_rows, directory, index_key in (
        ("hero", hero_profiles, hero_evidence, hero_dir, "hero_towers"),
        ("growth", growth_profiles, growth_evidence, growth_dir, "growth_towers"),
        (
            "classified",
            classified_profiles or [],
            classified_evidence or [],
            classified_dir,
            "classified_towers",
        ),
    ):
        evidence_by_id = {
            str(item.get("tower_key", "")): item for item in evidence_rows
        }
        for profile in profiles:
            tower_id = str(profile.get("tower_id", ""))
            evidence = evidence_by_id.get(tower_id)
            if not tower_id or evidence is None:
                raise ValueError("塔数据仓库与实际证据清单不一致")
            payload = _tower_database_module(
                map_sha256, category, profile, evidence, map_version
            )
            serialized = json.dumps(
                payload, ensure_ascii=False, indent=2, sort_keys=True
            ) + "\n"
            path = directory / f"{tower_id}.json"
            path.write_text(serialized, encoding="utf-8")
            index[index_key].append(
                {
                    "tower_id": tower_id,
                    "tower_name": profile.get("tower_name") or UNKNOWN,
                    "path": path.relative_to(output_root).as_posix(),
                    "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                }
            )

    rules_dir = output_root / "system_rules"
    for rule in system_rules or []:
        rule_id = str(rule.get("rule_id", "")).strip()
        if not rule_id:
            raise ValueError("系统规则缺少稳定标识")
        rules_dir.mkdir(parents=True, exist_ok=True)
        path = rules_dir / f"{rule_id}.json"
        payload = {"schema_version": 1, "map_sha256": map_sha256, **rule}
        path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        index["system_rules"].append(
            {
                "rule_id": rule_id,
                "name": rule.get("name") or rule_id,
                "path": path.relative_to(output_root).as_posix(),
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            }
        )

    index_path = output_root / "index.json"
    index_path.write_text(
        json.dumps(index, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return {
        "tower_database_count": (
            len(index["hero_towers"])
            + len(index["growth_towers"])
            + len(index["classified_towers"])
        ),
        "hero_tower_database_count": len(index["hero_towers"]),
        "growth_tower_database_count": len(index["growth_towers"]),
        "classified_tower_database_count": len(index["classified_towers"]),
    }


def archive_samples(output_root: Path) -> list[Path]:
    source_dir = output_root / "hero_towers"
    archive_dir = output_root / "samples" / "hero_towers"
    archived: list[Path] = []
    for name in SAMPLE_NAMES:
        source = source_dir / name
        if not source.exists():
            continue
        archive_dir.mkdir(parents=True, exist_ok=True)
        target = archive_dir / name
        if not target.exists():
            shutil.copy2(source, target)
        archived.append(target)
    return archived


def build_modules(
    current_dir: Path,
    map_path: Path,
    output_root: Path,
    tower_database_root: Path | None = None,
    map_version: str = "",
) -> dict[str, Any]:
    current_dir = Path(current_dir)
    output_root = Path(output_root)
    inventory = load_inventory(current_dir)
    campaign_data = read_campaign_ability_strings(Path(map_path))
    ability_texts = merge_ability_texts(current_dir, campaign_data)
    unit_catalog = load_unit_catalog(current_dir)
    script_path = current_dir / "raw" / "war3map.j"
    script_text = (
        script_path.read_text(encoding="utf-8", errors="replace")
        if script_path.exists()
        else ""
    )
    script_rule_fields = extract_script_rule_fields(script_text)
    for ability_id, reviewed in load_bounded_combat_review(current_dir / 'raw', hashlib.sha256(Path(map_path).read_bytes()).hexdigest()).items():
        script_rule_fields.setdefault(ability_id, {}).update(reviewed)
    system_rules = extract_fixed_hero_rules(script_text, ability_texts)
    unit_catalog["skill_mechanisms"] = extract_mechanisms(
        script_text, _jass_functions, split_arguments, _balanced_call_arguments,
        shared_functions={name for fields in script_rule_fields.values() for name in fields.get("_execution_functions", [])},
    )
    fumo_family_details = extract_fumo_family_summon_details(
        script_text,
        unit_catalog,
    )
    prophet_soul_details = extract_prophet_soul_absorb_details(script_text)
    profiles = load_hero_profiles(current_dir)
    player_records = load_player_skill_records(current_dir)

    hero_dir = output_root / "hero_towers"
    growth_dir = output_root / "growth_towers"
    hero_dir.mkdir(parents=True, exist_ok=True)
    growth_dir.mkdir(parents=True, exist_ok=True)

    unaccounted = 0
    hero_skill_count = 0
    growth_skill_count = 0
    unknown_names = 0
    audit_rows: list[dict[str, Any]] = []
    direct_only_hero_tower_count = 0
    related_name_count = 0
    structured_heroes: list[dict[str, Any]] = []
    structured_growth: list[dict[str, Any]] = []
    structured_classified: list[dict[str, Any]] = []
    actual_heroes: list[dict[str, Any]] = []
    actual_growth: list[dict[str, Any]] = []
    actual_classified: list[dict[str, Any]] = []
    for tower in inventory["hero_towers"]:
        tower_id = str(tower.get("tower_id", ""))
        profile = profiles.get(tower_id, {})
        skills, missing = hero_skill_records(
            tower,
            profile,
            player_records.get(tower_id, {}),
            ability_texts,
        )
        if tower_id == "h05Z":
            apply_fumo_family_summon_details(skills, fumo_family_details)
        if tower_id == "h06T":
            apply_prophet_soul_absorb_details(skills, prophet_soul_details)
        for skill in skills:
            cost = _button_state_resource_cost(ability_texts.get(skill["skill_key"], {}).get("tip", ""))
            if cost:
                skill.setdefault("detail_rows", []).append({"key": "button-state-cost", "label": "各状态魔法消耗", "value": cost})
        direct_only = profile.get("profile_kind") == "direct_hero_evidence_profile"
        direct_only_hero_tower_count += int(direct_only)
        related_name_count += sum(len(item.get("related_names") or []) for item in skills)
        unaccounted += missing
        hero_skill_count += len(skills)
        unknown_names += sum(item["name"].startswith("未找到技能名称") for item in skills)
        audit_rows.append(
            {
                "category": "英雄塔",
                "tower_name": tower["tower_name"],
                "skill_names": audit_skill_names(skills),
                "skill_count": len(skills),
                **missing_field_counts(skills),
            }
        )
        structured = structured_tower(
            tower, "hero", skills, direct_only, unit_catalog
        )
        structured_heroes.append(structured)
        actual_heroes.append(
            _actual_tower_evidence(
                tower,
                "hero",
                structured["skills"],
                ability_texts,
                unit_catalog,
                script_rule_fields,
                profile,
            )
        )
        (hero_dir / f"{tower['tower_name']}.md").write_text(
            render_tower(tower, "hero", skills, direct_only=direct_only), encoding="utf-8"
        )

    for tower in inventory["growth_towers"]:
        skills, missing = growth_skill_records(
            tower,
            ability_texts,
            max_ability_ids=_max_form_ability_ids(
                str(tower.get("tower_id", "")), unit_catalog
            ),
        )
        unaccounted += missing
        growth_skill_count += len(skills)
        unknown_names += sum(item["name"].startswith("未找到技能名称") for item in skills)
        audit_rows.append(
            {
                "category": "成长塔",
                "tower_name": tower["tower_name"],
                "skill_names": audit_skill_names(skills),
                "skill_count": len(skills),
                **missing_field_counts(skills),
            }
        )
        structured = structured_tower(
            tower, "growth", skills, False, unit_catalog
        )
        structured_growth.append(structured)
        actual_growth.append(
            _actual_tower_evidence(
                tower,
                "growth",
                structured["skills"],
                ability_texts,
                unit_catalog,
                script_rule_fields,
                raw_skills=skills,
            )
        )
        (growth_dir / f"{tower['tower_name']}.md").write_text(
            render_tower(tower, "growth", skills), encoding="utf-8"
        )

    for tower in inventory["classified_towers"]:
        skills, missing = growth_skill_records(
            tower,
            ability_texts,
            max_ability_ids=_max_form_ability_ids(
                str(tower.get("tower_id", "")), unit_catalog
            ),
        )
        unaccounted += missing
        unknown_names += sum(item["name"].startswith("未找到技能名称") for item in skills)
        structured = structured_tower(
            tower, "growth", skills, False, unit_catalog
        )
        structured["tower_type"] = "分类塔"
        structured_classified.append(structured)
        actual = _actual_tower_evidence(
            tower,
            "growth",
            structured["skills"],
            ability_texts,
            unit_catalog,
            script_rule_fields,
            raw_skills=skills,
        )
        actual.setdefault("fields", {})["tower.type"] = "分类塔"
        for profile_skill in structured["skills"]:
            evidence_skill = next((item for item in actual["skills"] if item["skill_key"] == profile_skill["skill_key"]), None)
            if not evidence_skill:
                continue
            rows = []
            for ability in _ability_records(evidence_skill["fields"]):
                damage = ability["actual_data"]["damage"]
                if "来源冲突" in damage:
                    for index, text in enumerate(damage.split("；")):
                        rows.append({"key": f"{ability['ability_id']}-damage-{index}", "label": "伤害来源对照" + str(index + 1), "value": text})
                effect = ability["actual_data"]["effect"]
                if "整数商设置技能等级" in effect:
                    rows.append({"key": f"{ability['ability_id']}-mana-level", "label": "技能等级变化", "value": effect})
            if rows:
                profile_skill.setdefault("detail_rows", []).extend(rows)
        actual_classified.append(actual)

    write_index(output_root / "英雄塔目录.md", "英雄塔目录", inventory["hero_towers"])
    write_index(output_root / "成长塔目录.md", "成长塔目录", inventory["growth_towers"])
    report = {
        "hero_tower_count": len(inventory["hero_towers"]),
        "growth_tower_count": len(inventory["growth_towers"]),
        "classified_tower_count": len(inventory["classified_towers"]),
        "tower_count": len(inventory["hero_towers"]) + len(inventory["growth_towers"]),
        "hero_skill_count": hero_skill_count,
        "growth_skill_count": growth_skill_count,
        "skill_count": hero_skill_count + growth_skill_count,
        "unknown_skill_name_count": unknown_names,
        "unaccounted_skill_count": unaccounted,
        "audit_tower_count": len(audit_rows),
        "direct_only_hero_tower_count": direct_only_hero_tower_count,
        "related_name_count": related_name_count,
        "growth_unit_form_count": sum(
            len(_upgrade_form_ids(str(tower.get("tower_id", "")), unit_catalog))
            for tower in inventory["growth_towers"]
        ),
    }
    report["growth_upgrade_form_count"] = (
        report["growth_unit_form_count"] - report["growth_tower_count"]
    )
    missing_totals = {
        key: sum(row[key] for row in audit_rows)
        for key in (
            "name",
            "description",
            "damage",
            "damage_type",
            "cooldown",
            "range",
            "probability",
            "trigger",
        )
    }
    audit_lines = [
        "# 完整性检查",
        "",
        f"- 英雄塔：{report['hero_tower_count']} 座",
        f"- 成长塔：{report['growth_tower_count']} 座",
        f"- 塔总数：{report['tower_count']} 座",
        f"- 英雄塔技能或关联效果：{report['hero_skill_count']} 项",
        f"- 成长塔技能或关联效果：{report['growth_skill_count']} 项",
        f"- 未找到中文名称：{report['unknown_skill_name_count']} 项",
        f"- 未生成条目：{report['unaccounted_skill_count']} 项",
        f"- 只能确认直接按钮的英雄塔：{report['direct_only_hero_tower_count']} 座",
        f"- 条目内额外关联中文名称：{report['related_name_count']} 项",
        "- 剑圣归类：只在成长塔中保留",
        f"- 成长塔本体形态：{report['growth_unit_form_count']} 个",
        f"- 其中升级形态：{report['growth_upgrade_form_count']} 个",
        "",
        "## 缺失字段统计",
        "",
        f"- 技能名称未找到：{missing_totals['name']} 项",
        f"- 游戏内说明未找到：{missing_totals['description']} 项",
        f"- 实际伤害未找到：{missing_totals['damage']} 项",
        f"- 伤害类型未找到：{missing_totals['damage_type']} 项",
        f"- 冷却未找到：{missing_totals['cooldown']} 项",
        f"- 范围未找到：{missing_totals['range']} 项",
        f"- 概率未找到：{missing_totals['probability']} 项",
        f"- 触发条件未找到：{missing_totals['trigger']} 项",
        "",
        "## 逐塔检查",
        "",
        "| 分类 | 塔名 | 技能或关联效果 | 数量 | 名称未找到 | 说明未找到 | 伤害未找到 | 伤害类型未找到 | 冷却未找到 | 范围未找到 | 概率未找到 | 触发条件未找到 |",
        "|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    audit_lines.extend(
        "| {category} | {tower_name} | {skill_names} | {skill_count} | {name} | {description} | {damage} | {damage_type} | {cooldown} | {range} | {probability} | {trigger} |".format(
            **row
        )
        for row in audit_rows
    )
    audit_lines.append("")
    (output_root / "完整性检查.md").write_text(
        "\n".join(audit_lines), encoding="utf-8"
    )
    profile_document = {
        "schema_version": 4,
        "map_sha256": hashlib.sha256(Path(map_path).read_bytes()).hexdigest(),
        "hero_towers": structured_heroes,
        "growth_towers": structured_growth,
        "classified_towers": structured_classified,
    }
    (output_root / "player_profiles.json").write_text(
        json.dumps(profile_document, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    comparison_evidence = {
        "schema_version": 1,
        "map_sha256": profile_document["map_sha256"],
        "hero_towers": actual_heroes,
        "growth_towers": actual_growth,
        "classified_towers": actual_classified,
        "system_rules": system_rules,
    }
    (output_root / "comparison_evidence.json").write_text(
        json.dumps(comparison_evidence, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    database_report = write_tower_database(
        tower_database_root or output_root / "tower_database",
        profile_document["map_sha256"],
        structured_heroes,
        structured_growth,
        actual_heroes,
        actual_growth,
        structured_classified,
        actual_classified,
        map_version,
        system_rules,
    )
    report.update(database_report)
    return report


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="生成正式中文塔模块")
    parser.add_argument("--current-dir", type=Path, default=ROOT / "data" / "current")
    parser.add_argument(
        "--map", type=Path, default=ROOT / "maps_inbox" / "qcloud_20191880.w3x"
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "data" / "current" / "tower_database" / "player_modules",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    archive_samples(args.output_dir)
    campaign_data = read_campaign_ability_strings(args.map)
    raw_target = args.current_dir / "raw" / "Units__CampaignAbilityStrings.txt"
    raw_target.write_bytes(campaign_data)
    report = build_modules(
        args.current_dir,
        args.map,
        args.output_dir,
        args.current_dir / "tower_database" / "version_repository",
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
