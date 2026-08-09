from __future__ import annotations

import argparse
import importlib.util
import re
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape


TARGET_NAMES = [
    "BTS",
    "BTT",
    "BTY",
    "BI1",
    "B1m",
    "BIS",
    "BIT",
    "BIY",
    "BIl",
    "BIm",
    "BIo",
    "BW6",
    "BW7",
    "qW",
    "qX",
    "qZ",
    "qa",
]

RELATED_FUNCTIONS = [
    "BIS",
    "BIT",
    "BIU",
    "BIV",
    "BIW",
    "BIX",
    "BIY",
    "BIZ",
    "BIa",
    "BIb",
    "BIc",
    "BId",
    "BIe",
    "BIf",
    "BIg",
    "BIh",
    "BIi",
    "BIj",
    "BIk",
    "BIl",
    "BIm",
    "BIn",
    "BIo",
    "BIp",
    "BIq",
    "BIr",
    "BIs",
    "BIt",
    "BIu",
    "BIv",
    "BIw",
    "BIx",
    "BIy",
    "BIz",
    "BI0",
    "BI1",
    "BI2",
    "BI3",
    "BI4",
    "BI5",
    "BI6",
    "BW6",
    "BW7",
    "BW8",
    "qW",
    "qX",
    "qY",
    "qZ",
    "qa",
    "BTS",
    "BTT",
    "BTU",
    "BTV",
    "BTW",
    "BTX",
    "BTY",
    "BTZ",
    "BTa",
]

TRACK_VARS = [
    "BTS",
    "BTT",
    "BTY",
    "BI1",
    "B1m",
    "BIS",
    "BIT",
    "BIY",
    "BIl",
    "BIm",
    "BIo",
    "BW6",
    "BW7",
    "qW",
    "qX",
    "qZ",
    "qa",
    "If",
    "IX",
    "IW",
    "IV",
    "IN",
    "IL",
    "IM",
    "Iy",
    "IZ",
    "Ib",
    "Ia",
    "Ic",
    "Ie",
    "Id",
    "UX",
    "Za",
    "DR",
    "DS",
    "DT",
    "Le",
    "ZR",
    "ZT",
    "Rx",
    "Rt",
    "Kq",
    "Ks",
    "LV",
    "LU",
    "LT",
    "Fj",
    "Ku",
    "Lv",
    "Lw",
    "DU",
    "KD",
    "KE",
    "KI",
    "KH",
    "KJ",
    "KF",
    "ZP",
    "ZU",
    "Zc",
    "Zd",
    "gD",
    "Rp",
    "Ry",
    "Zi",
]

MECHANISMS = [
    {
        "name": "宠物技能升级",
        "trigger": "Rp",
        "init": "qY",
        "condition": "qW",
        "action": "qX",
        "ability": "A0QV",
        "notes": "目标 n07K；用于宠物技能升级，不是兽王/伏魔抓普通怪。",
    },
    {
        "name": "宠物捕获",
        "trigger": "Ry",
        "init": "qb",
        "condition": "qZ",
        "action": "qa",
        "ability": "A0QV",
        "notes": "目标 n085/n086/n08F；保存到 Rx[player]，随机 LV/LU 技能。",
    },
    {
        "name": "兽王抓怪",
        "trigger": "ZP",
        "init": "BIU",
        "condition": "BIS",
        "action": "BIT",
        "ability": "A0MN",
        "notes": "抓取 Player(11) 敌人，最多三格 IX/IW/IV；技能伤害在 BIY。",
    },
    {
        "name": "兽王随从自动跟随/攻击",
        "trigger": "ZQ",
        "init": "BIW",
        "condition": "",
        "action": "BIV",
        "ability": "",
        "notes": "2秒周期，随从离兽王太远会拉回，并向 ZO 附近攻击。",
    },
    {
        "name": "兽王随从技能伤害",
        "trigger": "ZU",
        "init": "BIZ",
        "condition": "BIX",
        "action": "BIY",
        "ability": "",
        "notes": "监听 IX/IW/IV 释放技能，按随从等级和兽王魔法计算伤害。",
    },
    {
        "name": "伏魔建造绑定英雄",
        "trigger": "ZY",
        "init": "BIi",
        "condition": "BIg",
        "action": "BIh",
        "ability": "",
        "notes": "建造 h05Z 后创建 H05Y/H06F，保存 UX/Za，并随机 DR/DS/DT 成长。",
    },
    {
        "name": "伏魔抓怪",
        "trigger": "Zc",
        "init": "BIn",
        "condition": "BIl",
        "action": "BIm",
        "ability": "A0NF",
        "notes": "抓取等级<=12的非英雄敌人，花费8木，最多三格 IZ/Ib/Ia。",
    },
    {
        "name": "伏魔随从自动跟随/攻击",
        "trigger": "Zd",
        "init": "BIp",
        "condition": "",
        "action": "BIo",
        "ability": "",
        "notes": "2秒周期，随从离 UX 太远会拉回，并向 Za 附近攻击。",
    },
    {
        "name": "伏魔随从技能伤害",
        "trigger": "Ze",
        "init": "BIs",
        "condition": "BIq",
        "action": "BIr",
        "ability": "",
        "notes": "监听 IZ/Ib/Ia 释放技能，按伏魔英雄属性、魔法和随从等级计算。",
    },
    {
        "name": "伏魔主动召唤随从",
        "trigger": "Zi",
        "init": "BI1",
        "condition": "BIz",
        "action": "BI0",
        "ability": "A0NG",
        "notes": "不是抓怪，是伏魔花费金币/魔法召唤随机随从和随机技能。",
    },
    {
        "name": "猎人塔捕获",
        "trigger": "gD",
        "init": "BW8",
        "condition": "BW6",
        "action": "BW7",
        "ability": "A0RQ",
        "notes": "捕获一个敌人到 Le，持续600秒，不分配随机技能。",
    },
    {
        "name": "BTS/BTT/BTY 相关链",
        "trigger": "eD/eE/eG",
        "init": "BTS/BTV/BTa",
        "condition": "BTT/BTY",
        "action": "BTR/BTU/BTZ",
        "ability": "A0M8/A0MA/A0M9/A0MB/A0PL",
        "notes": "与 h05R 建造、成长 DR/DS/DT、技能选择有关；当前未证实属于兽王/伏魔抓怪核心。",
        "confidence": "中：关联成长和技能选择，但不是抓怪核心链",
    },
]

MEANING_HINTS = {
    "BTS": ("函数：注册 h05R 建造完成触发器", "中"),
    "BTT": ("函数：判断正在建造的单位是否为 h05R", "中"),
    "BTY": ("函数：判断一组技能选择 A0M8/A0MA/A0M9/A0MB/A0PL", "中"),
    "BI1": ("函数：注册伏魔主动召唤随从技能 A0NG", "高"),
    "B1m": ("未找到，疑似用户把 BIm 看成 B1m", "低"),
    "BIS": ("函数：兽王抓怪条件，核心技能 A0MN", "高"),
    "BIT": ("函数：兽王抓怪执行，改归属、加技能、塞入 IX/IW/IV", "高"),
    "BIY": ("函数：兽王抓后随从技能伤害公式", "高"),
    "BIl": ("函数：伏魔抓怪条件，核心技能 A0NF", "高"),
    "BIm": ("函数：伏魔抓怪执行，改归属、加技能、塞入 IZ/Ib/Ia", "高"),
    "BIo": ("函数：伏魔随从周期跟随和攻击命令", "高"),
    "BW6": ("函数：猎人塔捕获条件 A0RQ", "高"),
    "BW7": ("函数：猎人塔捕获执行，保存 Le/ZR/ZT 并600秒限时", "高"),
    "qW": ("函数：宠物技能升级条件 A0QV + n07K", "高"),
    "qX": ("函数：宠物技能升级执行，使用 Kq/Ks/Rx/Rt", "高"),
    "qZ": ("函数：宠物捕获条件 A0QV + n085/n086/n08F", "高"),
    "qa": ("函数：宠物捕获执行，保存 Rx 并随机宠物技能", "高"),
    "If": ("兽王塔/兽王本体单位引用，随从攻击伤害的施法来源", "高"),
    "IX": ("兽王随从槽位1", "高"),
    "IW": ("兽王随从槽位2", "高"),
    "IV": ("兽王随从槽位3", "高"),
    "IN": ("兽王随从槽位1是否占用", "高"),
    "IL": ("兽王随从槽位2是否占用", "高"),
    "IM": ("兽王随从槽位3是否占用", "高"),
    "Iy": ("兽王抓取计数/冷却相关数组，条件里参与 A0MN 概率判断", "中"),
    "IZ": ("伏魔随从槽位1", "高"),
    "Ib": ("伏魔随从槽位2", "高"),
    "Ia": ("伏魔随从槽位3", "高"),
    "Ic": ("伏魔随从槽位1是否占用", "高"),
    "Ie": ("伏魔随从槽位2是否占用", "高"),
    "Id": ("伏魔随从槽位3是否占用", "高"),
    "UX": ("伏魔英雄/核心单位引用，随从伤害公式来源", "高"),
    "Za": ("伏魔核心位置，用于随从攻击落点", "高"),
    "DR": ("英雄成长：力量成长随机值数组", "高"),
    "DS": ("英雄成长：敏捷成长随机值数组", "高"),
    "DT": ("英雄成长：智力成长随机值数组", "高"),
    "Le": ("猎人塔捕获的随从单位", "高"),
    "ZR": ("猎人塔捕获施法/来源单位", "中"),
    "ZT": ("猎人塔捕获来源位置", "中"),
    "Rx": ("宠物单位数组，玩家对应宠物", "高"),
    "Rt": ("当前被宠物捕获/升级技能命中的目标单位", "高"),
    "Kq": ("宠物技能等级数组", "高"),
    "Ks": ("宠物技能升级计数/保底计数", "中"),
    "LV": ("宠物随机技能分支变量", "中"),
    "LU": ("宠物随机技能分支变量", "中"),
    "LT": ("宠物捕获次数/统计变量", "低"),
    "Fj": ("宠物捕获是否已拥有宠物的标记", "中"),
    "Ku": ("宠物基础天赋等级/前置判断", "中"),
    "Lv": ("猎人塔捕获CD剩余秒数疑似变量", "中"),
    "Lw": ("猎人塔首次捕获时随机科技初始化标记", "中"),
    "DU": ("BTS/BTY链的技能选择次数/等级门槛", "中"),
    "KD": ("BTY链技能 A0M8 是否已学习标记", "中"),
    "KE": ("BTY链技能 A0MA 是否已学习标记", "中"),
    "KI": ("BTY链技能 A0M9 是否已学习标记", "中"),
    "KH": ("BTY链技能 A0MB 是否已学习标记", "中"),
    "KJ": ("BTY链技能 A0PL 是否已学习标记", "中"),
    "KF": ("BTY链 A0PL/A0PM 切换标记", "中"),
    "ZP": ("兽王抓怪触发器", "高"),
    "ZU": ("兽王随从技能伤害触发器", "高"),
    "Zc": ("伏魔抓怪触发器", "高"),
    "Zd": ("伏魔随从周期攻击触发器", "高"),
    "gD": ("猎人塔捕获触发器", "高"),
    "Rp": ("宠物技能升级触发器", "高"),
    "Ry": ("宠物捕获触发器", "高"),
    "Zi": ("伏魔主动召唤随从触发器", "高"),
}

ATTACK_TYPE_ZH = {
    "ATTACK_TYPE_HERO": "英雄",
    "ATTACK_TYPE_MELEE": "普通/近战",
    "ATTACK_TYPE_PIERCE": "穿刺",
    "ATTACK_TYPE_CHAOS": "混乱",
}

DAMAGE_TYPE_ZH = {
    "DAMAGE_TYPE_NORMAL": "普通伤害",
    "DAMAGE_TYPE_ENHANCED": "增强/无视护甲疑似",
}


def load_analyzer():
    module_path = Path(__file__).resolve().parent / "analyze_w3x.py"
    spec = importlib.util.spec_from_file_location("analyze_w3x", module_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载解析脚本: {module_path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def clean(text: object, limit: int = 220) -> str:
    value = "" if text is None else str(text)
    value = value.replace("\t", " ").replace("\r", "")
    value = re.sub(r"\s+", " ", value).strip()
    if len(value) > limit:
        return value[: limit - 3] + "..."
    return value


def decode_hex_rawcode(hex_code: str) -> str:
    value = int(hex_code[1:], 16)
    return value.to_bytes(4, "big", signed=False).decode("latin1", errors="replace")


def encode_rawcode(rawcode: str) -> str:
    return "$" + "".join(f"{ord(ch):02X}" for ch in rawcode)


def extract_functions(lines: list[str]) -> dict[str, dict]:
    functions: dict[str, dict] = {}
    current = None
    current_start = 0
    current_lines: list[tuple[int, str]] = []
    for line_no, line in enumerate(lines, start=1):
        match = re.match(r"^function\s+([A-Za-z0-9_]+)\s+takes\b", line.strip())
        if match:
            current = match.group(1)
            current_start = line_no
            current_lines = [(line_no, line)]
            continue
        if current is not None:
            current_lines.append((line_no, line))
            if line.strip() == "endfunction":
                functions[current] = {
                    "name": current,
                    "start": current_start,
                    "end": line_no,
                    "lines": current_lines,
                    "text": "\n".join(item[1] for item in current_lines),
                }
                current = None
                current_lines = []
    return functions


def find_function_for_line(functions: dict[str, dict], line_no: int) -> str:
    for name, func in functions.items():
        if func["start"] <= line_no <= func["end"]:
            return name
    return "globals/顶层"


def parse_globals(lines: list[str]) -> dict[str, dict]:
    in_globals = False
    result: dict[str, dict] = {}
    for line_no, raw in enumerate(lines, start=1):
        line = raw.strip()
        if line == "globals":
            in_globals = True
            continue
        if line == "endglobals":
            break
        if not in_globals or not line or line.startswith("//"):
            continue
        match = re.match(
            r"^(?P<type>[A-Za-z]+)(?P<array>\s+array)?\s+(?P<name>[A-Za-z0-9_]+)(?:=(?P<init>.*))?$",
            line,
        )
        if not match:
            continue
        var_type = match.group("type") + (" array" if match.group("array") else "")
        result[match.group("name")] = {
            "line": line_no,
            "type": var_type,
            "init": clean(match.group("init") or ""),
            "code": raw,
        }
    return result


def load_lookup(mod, extracted_dir: Path) -> dict[str, dict]:
    lookup: dict[str, dict] = {}
    for path in sorted(extracted_dir.glob("Units__*Strings.txt")) + sorted(extracted_dir.glob("Units__*AbilityStrings.txt")):
        if not path.exists():
            continue
        try:
            sections = mod.parse_txt_sections(path)
        except Exception:
            continue
        for raw_id, values in sections.items():
            name = values.get("Name") or values.get("Tip") or ""
            tip = values.get("Tip", "")
            uber = values.get("Ubertip", "")
            if raw_id not in lookup:
                lookup[raw_id] = {
                    "id": raw_id,
                    "name": clean(name, 80),
                    "tip": clean(tip, 160),
                    "ubertip": clean(uber, 220),
                    "source": path.name,
                }
            else:
                if not lookup[raw_id].get("name") and name:
                    lookup[raw_id]["name"] = clean(name, 80)
                if uber and not lookup[raw_id].get("ubertip"):
                    lookup[raw_id]["ubertip"] = clean(uber, 220)
    for slk_name in [
        "Units__AbilityData.slk",
        "Units__ItemData.slk",
        "Units__UnitData.slk",
        "Units__UnitBalance.slk",
        "Units__UnitWeapons.slk",
        "Units__UnitUI.slk",
        "Units__UpgradeData.slk",
    ]:
        path = extracted_dir / slk_name
        if not path.exists():
            continue
        try:
            rows = mod.parse_slk(path)
        except Exception:
            continue
        for row_id, row in rows.items():
            item = lookup.setdefault(row_id, {"id": row_id, "name": "", "tip": "", "ubertip": "", "source": slk_name})
            item.setdefault("slk", {}).update(row)
            if not item.get("name"):
                for key in ("Name", "name", "unitname", "comment", "EditorName"):
                    if row.get(key):
                        item["name"] = clean(row.get(key), 80)
                        break
    return lookup


def resolve_id(rawcode: str, lookup: dict[str, dict]) -> str:
    if not rawcode:
        return ""
    item = lookup.get(rawcode, {})
    name = item.get("name") or item.get("tip") or ""
    if name:
        return f"{rawcode}（{name}）"
    return rawcode


def rawcodes_in_text(text: str) -> list[str]:
    result = []
    for match in re.finditer(r"\$[0-9A-Fa-f]{8}", text):
        result.append(decode_hex_rawcode(match.group(0)))
    for match in re.finditer(r"\b[A-Za-z0-9]{4}\b", text):
        code = match.group(0)
        if code[0] in "AaNnHhUuOoIiRrB" and code not in result:
            result.append(code)
    return result


def numbers_in_text(text: str) -> list[str]:
    return re.findall(r"(?<![A-Za-z0-9_])\d+(?:\.\d+)?", text)


def classify_occurrence(name: str, line: str) -> str:
    stripped = line.strip()
    if re.match(rf"^function\s+{re.escape(name)}\b", stripped):
        return "函数定义"
    if re.search(rf"\bcall\s+{re.escape(name)}\s*\(", stripped):
        return "函数调用"
    if re.search(rf"\bfunction\s+{re.escape(name)}\b", stripped):
        return "触发器绑定"
    if re.search(rf"\bset\s+{re.escape(name)}(?:\[|=|\s)", stripped):
        return "赋值"
    if re.search(rf"\b{re.escape(name)}\s*=", stripped):
        return "赋值疑似"
    return "读取/条件"


def collect_occurrences(lines: list[str], functions: dict[str, dict], name: str, lookup: dict[str, dict]) -> list[dict]:
    pattern = re.compile(rf"\b{re.escape(name)}\b")
    rows = []
    for line_no, line in enumerate(lines, start=1):
        if not pattern.search(line):
            continue
        ids = [resolve_id(code, lookup) for code in rawcodes_in_text(line)]
        nums = numbers_in_text(line)
        rows.append(
            {
                "名称": name,
                "行号": str(line_no),
                "所在函数": find_function_for_line(functions, line_no),
                "类型": classify_occurrence(name, line),
                "关联ID": "; ".join(ids),
                "关联数值": ", ".join(nums[:20]),
                "代码": clean(line, 260),
            }
        )
    return rows


def split_top_level_args(text: str) -> list[str]:
    args: list[str] = []
    start = 0
    depth = 0
    in_string = False
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == '"':
            in_string = not in_string
        elif not in_string:
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            elif ch == "," and depth == 0:
                args.append(text[start:i].strip())
                start = i + 1
        i += 1
    args.append(text[start:].strip())
    return args


def parse_call_args(line: str, function_name: str) -> list[str] | None:
    marker = function_name + "("
    start = line.find(marker)
    if start < 0:
        return None
    arg_start = start + len(marker)
    depth = 1
    in_string = False
    i = arg_start
    while i < len(line):
        ch = line[i]
        if ch == '"':
            in_string = not in_string
        elif not in_string:
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    return split_top_level_args(line[arg_start:i])
        i += 1
    return None


def nearest_spell_condition(func_lines: list[tuple[int, str]], line_no: int) -> str:
    candidates = [(ln, line) for ln, line in func_lines if ln <= line_no and "GetSpellAbilityId()==" in line]
    if not candidates:
        return ""
    line = candidates[-1][1]
    match = re.search(r"GetSpellAbilityId\(\)==(\$[0-9A-Fa-f]{8})", line)
    if match:
        return decode_hex_rawcode(match.group(1))
    return ""


def collect_damage_formulas(functions: dict[str, dict], lookup: dict[str, dict]) -> list[dict]:
    damage_functions = {
        "BIY": "兽王随从技能伤害",
        "BIr": "伏魔随从技能伤害",
        "BI3": "伏魔主动技能 A0NH/A0NG 相关伤害",
        "BI6": "伏魔熊猫/元神攻击附加伤害",
    }
    rows: list[dict] = []
    for func_name, mechanism in damage_functions.items():
        func = functions.get(func_name)
        if not func:
            continue
        for line_no, line in func["lines"]:
            if "UnitDamagePointLoc" not in line and "UnitDamageTarget" not in line:
                continue
            call_name = "UnitDamagePointLoc" if "UnitDamagePointLoc" in line else "UnitDamageTarget"
            args = parse_call_args(line, call_name) or []
            ability_id = nearest_spell_condition(func["lines"], line_no)
            if call_name == "UnitDamagePointLoc" and len(args) >= 7:
                source, delay, area, target_loc = args[0], args[1], args[2], args[3]
                formula, attack_type, damage_type = args[-3], args[-2], args[-1]
            elif len(args) >= 5:
                source, delay, area, target_loc = args[0], "", "", args[1]
                formula, attack_type, damage_type = args[-3], args[-2], args[-1]
            else:
                source = delay = area = target_loc = formula = attack_type = damage_type = ""
            rows.append(
                {
                    "机制": mechanism,
                    "函数": func_name,
                    "行号": str(line_no),
                    "触发技能ID": ability_id,
                    "触发技能名称": resolve_id(ability_id, lookup) if ability_id else "",
                    "攻击来源": source,
                    "延迟": delay,
                    "范围": area,
                    "目标/位置": target_loc,
                    "伤害公式": formula,
                    "攻击类型": attack_type,
                    "攻击类型中文": ATTACK_TYPE_ZH.get(attack_type, ""),
                    "伤害类型": damage_type,
                    "伤害类型说明": DAMAGE_TYPE_ZH.get(damage_type, ""),
                    "代码位置": f"war3map.j:{line_no}",
                    "可信度": "高：直接来自 UnitDamagePointLoc/UnitDamageTarget",
                    "原始代码": clean(line, 360),
                }
            )
    return rows


def display_text_near(func_lines: list[tuple[int, str]], line_no: int) -> str:
    for ln, line in func_lines:
        if line_no <= ln <= line_no + 4 and "Display" in line:
            return clean(line, 180)
    for ln, line in func_lines:
        if line_no - 3 <= ln <= line_no and "Display" in line:
            return clean(line, 180)
    return ""


def collect_added_skills(functions: dict[str, dict], lookup: dict[str, dict]) -> list[dict]:
    source_map = {
        "BIT": "兽王抓怪后随机技能/天赋",
        "BIm": "伏魔抓怪后随机技能/天赋",
        "BI0": "伏魔主动召唤随机随从技能",
        "qa": "宠物捕获后随机技能",
        "qX": "宠物技能升级时提升技能等级",
        "BTZ": "BTS/BTY链技能学习",
        "BW7": "猎人塔捕获附加能力",
    }
    rows: list[dict] = []
    for func_name, mechanism in source_map.items():
        func = functions.get(func_name)
        if not func:
            continue
        for line_no, line in func["lines"]:
            if "UnitAddAbilityBJ(" not in line and "IncUnitAbilityLevelSwapped(" not in line and "SetUnitAbilityLevelSwapped(" not in line:
                continue
            call_name = "UnitAddAbilityBJ"
            if "IncUnitAbilityLevelSwapped(" in line:
                call_name = "IncUnitAbilityLevelSwapped"
            elif "SetUnitAbilityLevelSwapped(" in line:
                call_name = "SetUnitAbilityLevelSwapped"
            args = parse_call_args(line, call_name) or []
            ability_id = ""
            target = ""
            if args:
                first = args[0]
                match = re.search(r"\$[0-9A-Fa-f]{8}", first)
                if match:
                    ability_id = decode_hex_rawcode(match.group(0))
                target = args[1] if len(args) > 1 else ""
            if not ability_id:
                continue
            lookup_item = lookup.get(ability_id, {})
            slk = lookup_item.get("slk", {})
            fields = []
            if isinstance(slk, dict):
                for key in ["code", "DataA1", "DataB1", "DataC1", "Cool1", "Dur1", "HeroDur1", "Area1", "Rng1", "targs1", "BuffID1"]:
                    if key in slk:
                        fields.append(f"{key}={slk[key]}")
            rows.append(
                {
                    "机制": mechanism,
                    "函数": func_name,
                    "行号": str(line_no),
                    "操作": call_name,
                    "技能ID": ability_id,
                    "技能名称": resolve_id(ability_id, lookup),
                    "添加/修改对象": target,
                    "说明文本": display_text_near(func["lines"], line_no),
                    "关键SLK字段": "；".join(fields[:12]),
                    "代码位置": f"war3map.j:{line_no}",
                    "可信度": "高：直接来自技能添加/等级修改调用",
                    "原始代码": clean(line, 320),
                }
            )
    return rows


def collect_trigger_chain(lines: list[str], functions: dict[str, dict], lookup: dict[str, dict]) -> list[dict]:
    rows: list[dict] = []
    for mech in MECHANISMS:
        fn_names = [x for x in [mech.get("init"), mech.get("condition"), mech.get("action")] if x]
        # init 里可能写成 A/B/C，拆开找。
        expanded = []
        for item in fn_names:
            expanded.extend([part for part in re.split(r"[/\s]+", item) if part])
        evidence_lines = []
        for fn_name in expanded:
            if fn_name in functions:
                func = functions[fn_name]
                for ln, line in func["lines"]:
                    if "TriggerRegister" in line or "TriggerAdd" in line or "return " in line or "SetUnitOwner" in line or "UnitDamagePointLoc" in line:
                        evidence_lines.append(f"{ln}: {clean(line, 160)}")
        # 补全全局调用，例如 call BI1()/call BTS()。
        for line_no, line in enumerate(lines, start=1):
            for fn_name in expanded:
                if re.search(rf"\bcall\s+{re.escape(fn_name)}\s*\(\)", line):
                    evidence_lines.append(f"{line_no}: {clean(line, 160)}")
        ability = mech.get("ability", "")
        rows.append(
            {
                "机制": mech["name"],
                "触发器": mech.get("trigger", ""),
                "初始化函数": mech.get("init", ""),
                "条件函数": mech.get("condition", ""),
                "执行函数": mech.get("action", ""),
                "核心技能ID": ability,
                "核心技能名称": resolve_id(ability, lookup) if ability else "",
                "事件/调用链证据": "\n".join(evidence_lines[:12]),
                "结论": mech.get("notes", ""),
                "可信度": mech.get("confidence") or ("高" if ability or "兽王" in mech["name"] or "伏魔" in mech["name"] else "中"),
            }
        )
    return rows


def summarize_variable_rows(occurrence_map: dict[str, list[dict]], globals_map: dict[str, dict], lookup: dict[str, dict]) -> list[dict]:
    rows: list[dict] = []
    for name in TRACK_VARS:
        occ = occurrence_map.get(name, [])
        assignment = [row for row in occ if row["类型"].startswith("赋值")]
        reads = [row for row in occ if row["类型"] in ("读取/条件", "触发器绑定", "函数调用")]
        funcs = sorted({row["所在函数"] for row in occ})
        ids = []
        nums = []
        for row in occ:
            ids.extend([item for item in row["关联ID"].split("; ") if item])
            nums.extend([item for item in row["关联数值"].split(", ") if item])
        hint, confidence = MEANING_HINTS.get(name, ("疑似关联变量，需要人工确认", "低"))
        decl = globals_map.get(name)
        status = "存在" if occ else "未找到"
        if name == "B1m" and not occ:
            hint = "未在脚本中找到；高度疑似 BIm 的误读，BIm 是伏魔抓怪执行函数。"
            confidence = "低"
        rows.append(
            {
                "变量名/函数名": name,
                "类型/声明": (decl["type"] if decl else "函数或未声明") if status == "存在" else "未找到",
                "声明位置": f"war3map.j:{decl['line']}" if decl else "",
                "可能含义": hint,
                "出现次数": str(len(occ)),
                "赋值次数": str(len(assignment)),
                "读取/绑定次数": str(len(reads)),
                "主要出现函数": ", ".join(funcs[:18]),
                "关联单位/技能/物品": "; ".join(sorted(set(ids))[:20]),
                "关联数值": ", ".join(sorted(set(nums), key=lambda x: (len(x), x))[:25]),
                "可信度": confidence,
                "关键位置": "; ".join(f"{row['行号']}:{row['类型']}" for row in occ[:12]),
            }
        )
    return rows


def collect_code_snippets(functions: dict[str, dict], lookup: dict[str, dict]) -> list[dict]:
    interesting_tokens = [
        "GetSpellAbilityId",
        "GetUnitTypeId",
        "SetUnitOwner",
        "UnitAddAbilityBJ",
        "SetUnitUserData",
        "GetUnitUserData",
        "UnitDamagePointLoc",
        "TriggerRegister",
        "TriggerAddCondition",
        "TriggerAddAction",
        "SetPlayerStateBJ",
        "SetUnitManaBJ",
        "UnitApplyTimedLifeBJ",
        "CreateNUnitsAtLoc",
        "IssuePointOrderLoc",
        "DisplayTimedText",
        "DisplayText",
        "SetUnitAbilityLevelSwapped",
        "IncUnitAbilityLevelSwapped",
        "DR[",
        "DS[",
        "DT[",
    ]
    rows: list[dict] = []
    for fn_name in RELATED_FUNCTIONS:
        func = functions.get(fn_name)
        if not func:
            rows.append(
                {
                    "函数": fn_name,
                    "行号": "",
                    "类别": "未找到",
                    "关联ID": "",
                    "代码位置": "",
                    "代码": "未在 war3map.j 中找到",
                }
            )
            continue
        for line_no, line in func["lines"]:
            if not any(token in line for token in interesting_tokens):
                continue
            ids = [resolve_id(code, lookup) for code in rawcodes_in_text(line)]
            rows.append(
                {
                    "函数": fn_name,
                    "行号": str(line_no),
                    "类别": classify_occurrence(fn_name, line) if fn_name in line else "关键代码",
                    "关联ID": "; ".join(ids),
                    "代码位置": f"war3map.j:{line_no}",
                    "代码": clean(line, 360),
                }
            )
    return rows


def markdown_table(rows: list[dict], columns: list[str], max_rows: int | None = None) -> str:
    shown = rows if max_rows is None else rows[:max_rows]
    lines = ["| " + " | ".join(columns) + " |", "| " + " | ".join(["---"] * len(columns)) + " |"]
    for row in shown:
        values = []
        for col in columns:
            value = str(row.get(col, "")).replace("|", "\\|").replace("\n", "<br>")
            values.append(value)
        lines.append("| " + " | ".join(values) + " |")
    if max_rows is not None and len(rows) > max_rows:
        lines.append(f"\n仅展示前 {max_rows} 行，完整内容见 Excel。")
    return "\n".join(lines)


def column_letter(index: int) -> str:
    result = ""
    while index:
        index, remainder = divmod(index - 1, 26)
        result = chr(65 + remainder) + result
    return result


def display_width(value: object) -> int:
    width = 0
    for char in str(value):
        width += 2 if ord(char) > 127 else 1
    return width


def sheet_xml(rows: list[dict], columns: list[str]) -> str:
    total_rows = max(len(rows) + 1, 1)
    total_cols = max(len(columns), 1)
    dimension = f"A1:{column_letter(total_cols)}{total_rows}"
    widths = []
    for column in columns:
        max_width = display_width(column)
        for row in rows:
            max_width = max(max_width, display_width(row.get(column, "")))
        widths.append(min(max(max_width + 2, 10), 80))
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
    parts.append("</cols><sheetData>")
    parts.append('<row r="1">')
    for col_index, column in enumerate(columns, start=1):
        cell_ref = f"{column_letter(col_index)}1"
        parts.append(f'<c r="{cell_ref}" t="inlineStr" s="1"><is><t>{xml_escape(str(column))}</t></is></c>')
    parts.append("</row>")
    for row_index, row in enumerate(rows, start=2):
        parts.append(f'<row r="{row_index}">')
        for col_index, column in enumerate(columns, start=1):
            value = row.get(column, "")
            cell_ref = f"{column_letter(col_index)}{row_index}"
            parts.append(f'<c r="{cell_ref}" t="inlineStr"><is><t>{xml_escape(str(value))}</t></is></c>')
        parts.append("</row>")
    parts.append("</sheetData>")
    parts.append(f'<autoFilter ref="{dimension}"/>')
    parts.append("</worksheet>")
    return "".join(parts)


def workbook_xml(sheet_names: list[str]) -> str:
    sheets = []
    for index, name in enumerate(sheet_names, start=1):
        sheets.append(f'<sheet name="{xml_escape(name)}" sheetId="{index}" r:id="rId{index}"/>')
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
        '<cellXfs count="2"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        '<xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs>'
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        "</styleSheet>"
    )


def write_xlsx(path: Path, sheets: list[tuple[str, list[dict], list[str]]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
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
        for index, (_name, rows, columns) in enumerate(sheets, start=1):
            zf.writestr(f"xl/worksheets/sheet{index}.xml", sheet_xml(rows, columns))


def write_variable_report(path: Path, variable_rows: list[dict], occurrence_rows: list[dict], code_rows: list[dict]) -> None:
    lines = [
        "# 脚本变量分析",
        "",
        "## 说明",
        "",
        "- 本报告只基于 `war3map.j` 静态分析，地图脚本函数名/变量名明显被短名化。无法完全确定的地方会标记为“疑似”或“需要人工确认”。",
        "- `B1m` 在脚本中未找到，当前判断更像是 `BIm` 的误读；`BIm` 是伏魔抓怪执行函数。",
        "",
        "## 变量/函数总表",
        "",
        markdown_table(
            variable_rows,
            [
                "变量名/函数名",
                "类型/声明",
                "声明位置",
                "可能含义",
                "出现次数",
                "赋值次数",
                "读取/绑定次数",
                "主要出现函数",
                "关联单位/技能/物品",
                "关联数值",
                "可信度",
            ],
        ),
        "",
        "## 重点出现位置",
        "",
        markdown_table(
            occurrence_rows,
            ["名称", "行号", "所在函数", "类型", "关联ID", "关联数值", "代码"],
            max_rows=180,
        ),
        "",
        "## 关键代码片段",
        "",
        markdown_table(code_rows, ["函数", "行号", "类别", "关联ID", "代码"], max_rows=220),
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8-sig")


def write_capture_report(
    path: Path,
    chain_rows: list[dict],
    damage_rows: list[dict],
    skill_rows: list[dict],
    code_rows: list[dict],
) -> None:
    lines = [
        "# 抓取机制分析",
        "",
        "## 结论摘要",
        "",
        "- 兽王抓怪核心链：`BIU -> ZP(EVENT_PLAYER_UNIT_SPELL_EFFECT) -> BIS(A0MN条件) -> BIT(改归属/塞入 IX/IW/IV/随机技能)`。",
        "- 兽王抓后技能伤害：`BIZ -> ZU -> BIX -> BIY`，公式直接写在 `UnitDamagePointLoc`，攻击类型包含 HERO/MELEE/PIERCE/CHAOS。",
        "- 伏魔抓怪核心链：`BIn -> Zc(EVENT_PLAYER_UNIT_SPELL_EFFECT) -> BIl(A0NF条件) -> BIm(改归属/塞入 IZ/Ib/Ia/随机技能)`。",
        "- 伏魔抓后技能伤害：`BIs -> Ze -> BIq -> BIr`，公式主要按 `UX` 的智力/敏捷/魔法和随从等级计算。",
        "- 猎人塔捕获链：`BW8 -> gD -> BW6(A0RQ条件) -> BW7(改归属/600秒限时)`，这不是兽王/伏魔，但同属捕获机制。",
        "- 普通攻击力没有在抓怪函数里统一重写；疑似保留原单位普通攻击，脚本额外添加技能并用 `SetUnitUserData` 作为技能等级/伤害倍率。",
        "",
        "## 调用链与触发器",
        "",
        markdown_table(
            chain_rows,
            ["机制", "触发器", "初始化函数", "条件函数", "执行函数", "核心技能ID", "核心技能名称", "结论", "可信度"],
        ),
        "",
        "## 攻击类型 / 伤害公式",
        "",
        markdown_table(
            damage_rows,
            [
                "机制",
                "函数",
                "行号",
                "触发技能ID",
                "触发技能名称",
                "攻击来源",
                "范围",
                "伤害公式",
                "攻击类型",
                "攻击类型中文",
                "伤害类型",
                "可信度",
            ],
        ),
        "",
        "## 抓取后技能 / 特殊能力",
        "",
        markdown_table(
            skill_rows,
            ["机制", "函数", "行号", "操作", "技能ID", "技能名称", "添加/修改对象", "说明文本", "关键SLK字段", "可信度"],
            max_rows=220,
        ),
        "",
        "## 原始代码片段位置",
        "",
        markdown_table(code_rows, ["函数", "行号", "类别", "关联ID", "代码"], max_rows=260),
        "",
        "## 需要人工确认的点",
        "",
        "- `BIS` 和 `BIl` 条件里存在多个 `or/and`，JASS 的优先级会影响“空槽位”判断，建议后续人工核对实际触发范围。",
        "- 抓取后的普通攻击力未发现统一脚本改写；若要列每个被抓怪的普攻，需要把可抓目标单位ID再回连 `Units__UnitWeapons.slk`。",
        "- `BTS/BTT/BTY` 链与成长/技能选择有关，但当前证据不足以归入兽王/伏魔抓怪核心，报告中按“关联机制/疑似非核心”处理。",
    ]
    path.write_text("\n".join(lines), encoding="utf-8-sig")


def main() -> int:
    parser = argparse.ArgumentParser(description="深入分析兽王/伏魔/捕获脚本机制")
    parser.add_argument("--out", type=Path, default=Path("输出_绿色循环圈数据"))
    args = parser.parse_args()

    out_dir = args.out
    extracted_dir = out_dir / "extracted"
    jass_path = extracted_dir / "war3map.j"
    if not jass_path.exists():
        raise FileNotFoundError(f"找不到脚本文件: {jass_path}")

    mod = load_analyzer()
    lookup = load_lookup(mod, extracted_dir)
    lines = jass_path.read_text(encoding="utf-8", errors="replace").splitlines()
    functions = extract_functions(lines)
    globals_map = parse_globals(lines)

    occurrence_map = {
        name: collect_occurrences(lines, functions, name, lookup)
        for name in TRACK_VARS
    }
    occurrence_rows = [row for name in TRACK_VARS for row in occurrence_map.get(name, [])]
    variable_rows = summarize_variable_rows(occurrence_map, globals_map, lookup)
    chain_rows = collect_trigger_chain(lines, functions, lookup)
    damage_rows = collect_damage_formulas(functions, lookup)
    skill_rows = collect_added_skills(functions, lookup)
    code_rows = collect_code_snippets(functions, lookup)

    var_report = out_dir / "脚本变量分析.md"
    capture_report = out_dir / "抓取机制分析.md"
    xlsx_path = out_dir / "抓取后攻击数据_增强版.xlsx"

    write_variable_report(var_report, variable_rows, occurrence_rows, code_rows)
    write_capture_report(capture_report, chain_rows, damage_rows, skill_rows, code_rows)
    write_xlsx(
        xlsx_path,
        [
            (
                "变量追踪",
                variable_rows,
                [
                    "变量名/函数名",
                    "类型/声明",
                    "声明位置",
                    "可能含义",
                    "出现次数",
                    "赋值次数",
                    "读取/绑定次数",
                    "主要出现函数",
                    "关联单位/技能/物品",
                    "关联数值",
                    "可信度",
                    "关键位置",
                ],
            ),
            (
                "出现位置",
                occurrence_rows,
                ["名称", "行号", "所在函数", "类型", "关联ID", "关联数值", "代码"],
            ),
            (
                "调用链",
                chain_rows,
                ["机制", "触发器", "初始化函数", "条件函数", "执行函数", "核心技能ID", "核心技能名称", "事件/调用链证据", "结论", "可信度"],
            ),
            (
                "伤害公式",
                damage_rows,
                [
                    "机制",
                    "函数",
                    "行号",
                    "触发技能ID",
                    "触发技能名称",
                    "攻击来源",
                    "延迟",
                    "范围",
                    "目标/位置",
                    "伤害公式",
                    "攻击类型",
                    "攻击类型中文",
                    "伤害类型",
                    "伤害类型说明",
                    "代码位置",
                    "可信度",
                    "原始代码",
                ],
            ),
            (
                "抓后技能",
                skill_rows,
                ["机制", "函数", "行号", "操作", "技能ID", "技能名称", "添加/修改对象", "说明文本", "关键SLK字段", "代码位置", "可信度", "原始代码"],
            ),
            (
                "代码片段",
                code_rows,
                ["函数", "行号", "类别", "关联ID", "代码位置", "代码"],
            ),
        ],
    )

    print(f"脚本变量分析: {var_report}")
    print(f"抓取机制分析: {capture_report}")
    print(f"增强版Excel: {xlsx_path}")
    print(f"变量/函数总表: {len(variable_rows)} 行")
    print(f"出现位置: {len(occurrence_rows)} 行")
    print(f"伤害公式: {len(damage_rows)} 行")
    print(f"抓后技能: {len(skill_rows)} 行")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
