from __future__ import annotations

import argparse
import importlib.util
import re
import sys
from collections import Counter
from pathlib import Path


def load_analyzer():
    script_dir = Path(__file__).resolve().parent
    module_path = script_dir / "analyze_w3x.py"
    spec = importlib.util.spec_from_file_location("analyze_w3x", module_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载解析脚本: {module_path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def rawcode_to_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, int):
        data = value.to_bytes(4, "big", signed=False)
        return data.decode("latin1", errors="replace")
    text = str(value)
    return text.replace("\x00", "").strip()


def clean_snippet(text: str, limit: int = 180) -> str:
    text = text.replace("\t", " ").strip()
    text = re.sub(r"\s+", " ", text)
    if len(text) > limit:
        return text[: limit - 3] + "..."
    return text


def archive_block_rows(archive) -> list[dict]:
    rows: list[dict] = []
    for idx, block in enumerate(archive.block_table):
        if not (block.flags & 0x80000000):
            continue
        rows.append(
            {
                "index": idx,
                "offset": block.offset,
                "compressed_size": block.compressed_size,
                "file_size": block.file_size,
                "flags": f"0x{block.flags:08X}",
            }
        )
    return rows


def build_candidates(mod) -> list[str]:
    base = list(getattr(mod, "KNOWN_FILES", []))
    extra = [
        "(listfile)",
        "(attributes)",
        "war3map.w3u",
        "war3map.w3a",
        "war3map.w3t",
        "war3map.w3b",
        "war3map.w3q",
        "war3map.w3h",
        "war3map.w3d",
        "war3map.w3c",
        "war3map.wtg",
        "war3map.wct",
        "war3map.imp",
        "war3map.j",
        "war3map.lua",
        "war3map.wts",
        "war3mapMisc.txt",
        "war3mapSkin.txt",
        "Scripts\\war3map.j",
        "Scripts\\war3map.lua",
        "TriggerStrings.txt",
        "TriggerStrings\\TriggerStrings.txt",
        "Units\\AbilityData.slk",
        "Units\\AbilityMetaData.slk",
        "Units\\AbilityBuffData.slk",
        "Units\\AbilityFunc.txt",
        "Units\\AbilityStrings.txt",
        "Units\\AbilitySkin.txt",
        "Units\\AbilityWeapons.slk",
        "Units\\CampaignAbilityData.slk",
        "Units\\CampaignAbilityStrings.txt",
        "Units\\CampaignAbilityFunc.txt",
        "Units\\CampaignUnitStrings.txt",
        "Units\\HumanAbilityStrings.txt",
        "Units\\OrcAbilityStrings.txt",
        "Units\\UndeadAbilityStrings.txt",
        "Units\\NightElfAbilityStrings.txt",
        "Units\\NeutralAbilityStrings.txt",
        "Units\\CommonAbilityStrings.txt",
        "Units\\UnitData.slk",
        "Units\\UnitBalance.slk",
        "Units\\UnitWeapons.slk",
        "Units\\UnitAbilities.slk",
        "Units\\UnitUI.slk",
        "Units\\UnitMetaData.slk",
        "Units\\CampaignUnitData.slk",
        "Units\\CampaignUnitBalance.slk",
        "Units\\CampaignUnitWeapons.slk",
        "Units\\CampaignUnitAbilities.slk",
        "Units\\CampaignUnitUI.slk",
        "Units\\HumanUnitStrings.txt",
        "Units\\OrcUnitStrings.txt",
        "Units\\UndeadUnitStrings.txt",
        "Units\\NightElfUnitStrings.txt",
        "Units\\NeutralUnitStrings.txt",
        "Units\\CommonUnitStrings.txt",
        "Units\\ItemData.slk",
        "Units\\ItemStrings.txt",
        "Units\\ItemAbilityStrings.txt",
        "Units\\ItemFunc.txt",
        "Units\\ItemSkin.txt",
        "Units\\CampaignItemData.slk",
        "Units\\CampaignItemStrings.txt",
        "Units\\BuffData.slk",
        "Units\\BuffMetaData.slk",
        "Units\\BuffStrings.txt",
        "Units\\CampaignBuffData.slk",
        "Units\\CampaignBuffStrings.txt",
        "Units\\UpgradeData.slk",
        "Units\\UpgradeMetaData.slk",
        "Units\\UpgradeStrings.txt",
        "Units\\CampaignUpgradeData.slk",
        "Units\\CampaignUpgradeStrings.txt",
        "Splats\\UberSplatData.slk",
        "Splats\\SplatData.slk",
        "Doodads\\Doodads.slk",
        "Doodads\\DoodadMetaData.slk",
        "Doodads\\DoodadStrings.txt",
        "DestructableData.slk",
        "UI\\WorldEditStrings.txt",
        "UI\\TriggerData.txt",
        "UI\\TriggerStrings.txt",
        "UI\\TriggerData.fdf",
    ]
    seen: set[str] = set()
    result: list[str] = []
    for name in base + extra:
        if name not in seen:
            seen.add(name)
            result.append(name)
    return result


def scan_candidate_files(archive, candidates: list[str]) -> tuple[list[dict], list[dict], dict[str, dict]]:
    ok: list[dict] = []
    failed: list[dict] = []
    by_name: dict[str, dict] = {}
    for name in candidates:
        idx = archive.find_block_index(name)
        if idx is None:
            by_name[name] = {"name": name, "status": "未识别到", "block_index": ""}
            continue
        block = archive.block_table[idx]
        try:
            data = archive.read_file(name)
            row = {
                "name": name,
                "status": "成功读取",
                "block_index": idx,
                "size": len(data),
                "declared_size": block.file_size,
                "compressed_size": block.compressed_size,
                "flags": f"0x{block.flags:08X}",
            }
            ok.append(row)
            by_name[name] = row
        except Exception as exc:  # noqa: BLE001 - 报告里需要保留失败原因
            row = {
                "name": name,
                "status": "命中但读取失败",
                "block_index": idx,
                "size": "",
                "declared_size": block.file_size,
                "compressed_size": block.compressed_size,
                "flags": f"0x{block.flags:08X}",
                "error": clean_snippet(str(exc), 120),
            }
            failed.append(row)
            by_name[name] = row
    return ok, failed, by_name


def parse_slk_file(mod, path: Path) -> dict:
    rows = mod.parse_slk(path)
    field_counter: Counter[str] = Counter()
    for row in rows.values():
        field_counter.update(row.keys())
    return {
        "rows": len(rows),
        "fields": len(field_counter),
        "top_fields": [field for field, _ in field_counter.most_common(18)],
    }


def parse_txt_file(mod, path: Path) -> dict:
    sections = mod.parse_txt_sections(path)
    named = []
    for section_id, values in sections.items():
        joined = " ".join(str(v) for v in values.values())
        if any(key in joined for key in ["兽王", "伏魔", "捕获", "宠物", "Boss", "boss", "BOSS"]):
            named.append(
                {
                    "id": section_id,
                    "Name": values.get("Name", ""),
                    "Tip": values.get("Tip", ""),
                    "Ubertip": clean_snippet(values.get("Ubertip", ""), 120),
                }
            )
    return {"sections": len(sections), "interesting": named[:40], "all_sections": sections}


def extract_functions(jass_text: str) -> dict[str, dict]:
    lines = jass_text.splitlines()
    functions: dict[str, dict] = {}
    current_name = None
    current_start = 0
    current_lines: list[tuple[int, str]] = []
    fn_re = re.compile(r"^function\s+([A-Za-z0-9_]+)\s+takes\b")
    for line_no, line in enumerate(lines, start=1):
        match = fn_re.match(line.strip())
        if match:
            current_name = match.group(1)
            current_start = line_no
            current_lines = [(line_no, line)]
            continue
        if current_name is not None:
            current_lines.append((line_no, line))
            if line.strip() == "endfunction":
                functions[current_name] = {
                    "start": current_start,
                    "end": line_no,
                    "lines": current_lines,
                }
                current_name = None
                current_lines = []
    return functions


def search_keywords(lines: list[str], keywords: list[str]) -> dict[str, dict]:
    result: dict[str, dict] = {}
    for keyword in keywords:
        hits = []
        needle = keyword.lower()
        is_ascii = all(ord(ch) < 128 for ch in keyword)
        for line_no, line in enumerate(lines, start=1):
            haystack = line.lower() if is_ascii else line
            target = needle if is_ascii else keyword
            if target in haystack:
                hits.append({"line": line_no, "text": clean_snippet(line)})
        result[keyword] = {"count": len(hits), "examples": hits[:30]}
    return result


def selected_function_summary(functions: dict[str, dict], names: list[str]) -> list[dict]:
    important_tokens = [
        "GetSpellAbilityId",
        "SetUnitOwner",
        "UnitDamagePointLoc",
        "UnitDamageTarget",
        "CreateUnit",
        "SetUnitUserData",
        "GetUnitUserData",
        "ModifyHeroStat",
        "SetHeroInt",
        "SetHeroAgi",
        "SetHeroStr",
        "IssueTargetOrder",
        "IssuePointOrder",
        "A0MN",
        "A0NF",
        "A0RQ",
        "A0QV",
        "$41304D4E",
        "$41304E46",
        "$41305251",
        "$41305156",
        "当前攻击力",
    ]
    rows: list[dict] = []
    for name in names:
        item = functions.get(name)
        if item is None:
            rows.append({"name": name, "found": False})
            continue
        snippets = []
        for line_no, line in item["lines"]:
            if any(token in line for token in important_tokens):
                snippets.append({"line": line_no, "text": clean_snippet(line)})
        rows.append(
            {
                "name": name,
                "found": True,
                "start": item["start"],
                "end": item["end"],
                "snippets": snippets[:25],
            }
        )
    return rows


def find_formula_lines(lines: list[str]) -> list[dict]:
    patterns = [
        "UnitDamagePointLoc",
        "UnitDamageTarget",
        "SetUnitUserData",
        "GetUnitUserData",
        "ModifyHeroStat",
        "当前攻击力",
        "GetHeroStatBJ",
        "SetHeroInt",
        "SetHeroAgi",
        "SetHeroStr",
    ]
    rows = []
    for line_no, line in enumerate(lines, start=1):
        if any(pattern in line for pattern in patterns):
            rows.append({"line": line_no, "text": clean_snippet(line)})
    return rows


def parse_w3_object_table(mod, data: bytes) -> dict:
    parsed = mod.parse_w3u(data)
    version = parsed[0]
    original = parsed[1]
    custom = parsed[2]
    field_counter: Counter[str] = Counter()
    objects = []
    for group_name, group in [("原始对象修改", original), ("自定义对象", custom)]:
        for obj in group:
            obj_id = rawcode_to_text(getattr(obj, "new_id", ""))
            base_id = rawcode_to_text(getattr(obj, "base_id", ""))
            mods = getattr(obj, "modifications", [])
            field_counter.update(rawcode_to_text(getattr(mod_item, "field", "")) for mod_item in mods)
            objects.append(
                {
                    "group": group_name,
                    "base_id": base_id,
                    "new_id": obj_id,
                    "mods": len(mods),
                    "fields": [rawcode_to_text(getattr(mod_item, "field", "")) for mod_item in mods[:20]],
                }
            )
    return {
        "version": version,
        "original_count": len(original),
        "custom_count": len(custom),
        "field_counts": field_counter.most_common(40),
        "objects": objects,
    }


def markdown_table(headers: list[str], rows: list[list[str]]) -> list[str]:
    out = []
    out.append("| " + " | ".join(headers) + " |")
    out.append("| " + " | ".join(["---"] * len(headers)) + " |")
    for row in rows:
        safe = [str(cell).replace("|", "\\|").replace("\n", "<br>") for cell in row]
        out.append("| " + " | ".join(safe) + " |")
    return out


def write_file_list(
    output_path: Path,
    map_path: Path,
    archive,
    ok: list[dict],
    failed: list[dict],
    focus_rows: list[dict],
    blocks: list[dict],
) -> None:
    named_indices = {row["block_index"] for row in ok + failed if row.get("block_index") != ""}
    unnamed = [row for row in blocks if row["index"] not in named_indices]
    lines: list[str] = []
    lines.append("绿色循环圈外传 - 地图解包文件清单")
    lines.append("=" * 60)
    lines.append(f"地图文件: {map_path}")
    lines.append(f"地图大小: {map_path.stat().st_size} 字节")
    lines.append(f"MPQ有效数据块: {len(blocks)}")
    lines.append(f"成功识别并读取的命名文件: {len(ok)}")
    lines.append(f"命中但读取失败的候选路径: {len(failed)}")
    lines.append(f"未命名/未识别数据块: {len(unnamed)}")
    lines.append("")
    lines.append("重要说明: 地图内没有可靠读取到 (listfile)，因此无法百分百还原所有真实文件名。")
    lines.append("下面清单包含“已知候选名成功读取的文件”和“MPQ里仍存在但没有名字的数据块”。")
    lines.append("")

    lines.append("一、重点文件/目录检查")
    lines.append("名称\t状态\t块号\t大小/说明")
    for row in focus_rows:
        lines.append(
            f"{row['name']}\t{row['status']}\t{row.get('block_index', '')}\t{row.get('note', '')}"
        )
    lines.append("")

    lines.append("二、成功识别并读取的文件")
    lines.append("块号\t大小\t压缩后\tFlags\t文件名")
    for row in sorted(ok, key=lambda item: (str(item["name"]).lower())):
        lines.append(
            f"{row['block_index']}\t{row['size']}\t{row['compressed_size']}\t{row['flags']}\t{row['name']}"
        )
    lines.append("")

    if failed:
        lines.append("三、命中但读取失败的候选路径")
        lines.append("块号\t声明大小\t压缩后\tFlags\t候选名\t失败原因")
        for row in sorted(failed, key=lambda item: (str(item["name"]).lower())):
            lines.append(
                f"{row['block_index']}\t{row['declared_size']}\t{row['compressed_size']}\t{row['flags']}\t{row['name']}\t{row.get('error', '')}"
            )
        lines.append("")

    lines.append("四、未命名/未识别 MPQ 数据块")
    lines.append("说明: 这些块确实存在，但因为缺少 listfile，当前无法确认真实文件名。")
    lines.append("块号\t偏移\t声明大小\t压缩后\tFlags")
    for row in unnamed:
        lines.append(
            f"{row['index']}\t{row['offset']}\t{row['file_size']}\t{row['compressed_size']}\t{row['flags']}"
        )
    lines.append("")
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8-sig")


def write_analysis_report(
    output_path: Path,
    map_path: Path,
    focus_rows: list[dict],
    slk_summary: dict[str, dict],
    txt_summary: dict[str, dict],
    object_tables: dict[str, dict],
    keyword_result: dict[str, dict],
    function_rows: list[dict],
    formula_rows: list[dict],
    ability_hits: list[dict],
    unit_name_hits: list[dict],
    archive_stats: dict,
) -> None:
    lines: list[str] = []
    lines.append("# 绿色循环圈外传 数据来源分析")
    lines.append("")
    lines.append(f"- 地图文件: `{map_path}`")
    lines.append(f"- MPQ有效数据块: {archive_stats['block_count']}")
    lines.append(f"- 成功识别并读取的命名文件: {archive_stats['ok_count']}")
    lines.append(f"- 未命名/未识别数据块: {archive_stats['unknown_count']}")
    lines.append("")
    lines.append("## 总体判断")
    lines.append("")
    lines.append("- 地图没有可靠读取到 `(listfile)`，所以无法直接列出所有真实文件名；当前清单是“候选文件名扫描 + MPQ数据块”的结果。")
    lines.append("- `war3map.j` 存在并可读，但函数名和变量名大量短名化，例如 `BIS`、`BIT`、`BIl`、`BIm`、`DR/DS/DT`、`IX/IW/IV`，属于明显混淆/保护后的脚本风格。")
    lines.append("- 没有识别到 `war3map.w3u`，单位基础数据主要来自 `Units/*.slk`；捕获、成长、随从技能伤害、Boss特殊波次等机制主要藏在 `war3map.j`。")
    lines.append("- `war3map.w3a` 存在，里面是自定义技能/能力修改数据；技能的真正效果不能只看 SLK，必须结合脚本函数和 JASS 公式。")
    lines.append("")

    lines.append("## 重点文件检查")
    lines.extend(
        markdown_table(
            ["项目", "状态", "块号", "说明"],
            [[row["name"], row["status"], row.get("block_index", ""), row.get("note", "")] for row in focus_rows],
        )
    )
    lines.append("")

    lines.append("## 已经成功读取的数据")
    lines.append("")
    lines.append("### SLK 表")
    slk_rows = []
    for name, summary in sorted(slk_summary.items()):
        slk_rows.append(
            [
                name,
                str(summary["rows"]),
                str(summary["fields"]),
                ", ".join(summary["top_fields"][:12]),
            ]
        )
    lines.extend(markdown_table(["文件", "行数", "字段数", "主要字段"], slk_rows))
    lines.append("")
    lines.append("这些 SLK 表可以直接提供单位、技能、物品的静态字段，例如单位生命、护甲、移动速度、普通攻击字段、技能基础字段、物品基础字段。")
    lines.append("")

    lines.append("### TXT / WTS 文本")
    txt_rows = []
    for name, summary in sorted(txt_summary.items()):
        txt_rows.append([name, str(summary.get("sections", "")), summary.get("note", "")])
    lines.extend(markdown_table(["文件", "条目数", "说明"], txt_rows))
    lines.append("")

    if unit_name_hits:
        lines.append("### 关键单位/说明文本命中")
        rows = []
        for item in unit_name_hits:
            rows.append([item["file"], item["id"], item.get("Name", ""), item.get("Ubertip", "") or item.get("Tip", "")])
        lines.extend(markdown_table(["文件", "ID", "名称", "说明"], rows[:30]))
        lines.append("")

    lines.append("### 对象修改表")
    object_rows = []
    for name, summary in sorted(object_tables.items()):
        object_rows.append(
            [
                name,
                str(summary.get("version", "")),
                str(summary.get("original_count", "")),
                str(summary.get("custom_count", "")),
                ", ".join(f"{k}:{v}" for k, v in summary.get("field_counts", [])[:12]),
            ]
        )
    if object_rows:
        lines.extend(markdown_table(["文件", "版本", "原始修改数", "自定义对象数", "高频字段ID"], object_rows))
    else:
        lines.append("- 暂未成功解析到对象修改表。")
    lines.append("")

    if ability_hits:
        lines.append("### 捕获/随从相关技能 ID 命中")
        rows = []
        for item in ability_hits:
            rows.append(
                [
                    item["source"],
                    item["id"],
                    item.get("where", ""),
                    item.get("summary", ""),
                ]
            )
        lines.extend(markdown_table(["来源", "ID", "位置", "摘要"], rows))
        lines.append("")

    lines.append("## 缺失或尚未可靠读取的数据")
    lines.append("")
    lines.append("- `war3map.w3u`: 未识别到。说明单位自定义表可能没有以 W3U 形式保存，或被合并进 SLK/脚本/未命名块。")
    lines.append("- `war3map.w3t`: 未识别到。物品主要先看 `Units\\ItemData.slk` 和物品字符串。")
    lines.append("- `war3map.w3b`: 未识别到；但已读取到 `Units\\AbilityBuffData.slk`，Buff 相关数据应优先从这里、`war3map.w3a` 和脚本联查。")
    lines.append("- `war3map.w3q`: 未识别到；但已读取到 `Units\\UpgradeData.slk`，科技升级静态数据应优先从该 SLK 解析。")
    lines.append("- `Units\\BuffData.slk`: 当前未识别到；若后续需要完整 Buff 文本/图标，可能要继续扩展候选字典或检查未命名 MPQ 块。")
    lines.append("- `Scripts`、`Splats`、`TriggerStrings` 相关目录: 当前没有成功读取到对应文件；脚本主入口是 `war3map.j`。")
    lines.append("")

    lines.append("## 字段来源判断")
    lines.append("")
    lines.append("### 可以直接读取的字段")
    lines.append("")
    lines.append("- 单位基础属性: 优先来自 `Units\\UnitData.slk`、`Units\\UnitBalance.slk`、`Units\\UnitWeapons.slk`、`Units\\UnitUI.slk`、`Units\\UnitAbilities.slk`。")
    lines.append("- 单位中文名称和说明: 来自 `Units\\CampaignUnitStrings.txt` 和 `war3map.wts`。")
    lines.append("- 技能基础字段: 来自 `Units\\AbilityData.slk` 和 `war3map.w3a`。")
    lines.append("- 物品基础字段: 来自 `Units\\ItemData.slk`、`Units\\ItemStrings.txt`、`Units\\ItemAbilityStrings.txt`。")
    lines.append("- 伤害/护甲显示名称和倍率: 来自 `war3mapSkin.txt`、`war3mapMisc.txt`。")
    lines.append("")
    lines.append("### 需要从脚本计算或还原的字段")
    lines.append("")
    lines.append("- 兽王/伏魔抓取后的随从技能、技能伤害、触发攻击类型。")
    lines.append("- 伏魔英雄成长值和每次升级后的属性分配。")
    lines.append("- Boss/特殊波次机制，例如第 30 波飞艇随机单位、第 48 波熊猫 Boss。")
    lines.append("- 游戏内显示的“当前攻击力”文本，脚本里有按属性、技能等级、变量组合计算的显示公式。")
    lines.append("")

    lines.append("## war3map.j 关键词搜索")
    lines.append("")
    kw_rows = []
    for keyword, result in keyword_result.items():
        examples = "; ".join(f"{hit['line']}: {hit['text']}" for hit in result["examples"][:5])
        kw_rows.append([keyword, str(result["count"]), examples])
    lines.extend(markdown_table(["关键词", "命中次数", "前几处位置"], kw_rows))
    lines.append("")

    lines.append("## 关键脚本函数定位")
    lines.append("")
    lines.append("下面这些函数是目前最值得继续精读的区域。变量名已经被短名化，所以此处先记录位置、触发技能ID和可见公式。")
    lines.append("")
    for row in function_rows:
        if not row.get("found"):
            lines.append(f"- `{row['name']}`: 未找到。")
            continue
        lines.append(f"- `{row['name']}`: 行 {row['start']}-{row['end']}")
        for snippet in row.get("snippets", [])[:10]:
            lines.append(f"  - 行 {snippet['line']}: `{snippet['text']}`")
    lines.append("")

    lines.append("## 伤害/成长/攻击力公式线索")
    lines.append("")
    lines.append("这些位置说明部分数值不是单位表固定值，而是在脚本运行时计算。")
    formula_sample = formula_rows[:80]
    lines.extend(
        markdown_table(
            ["行号", "代码片段"],
            [[str(item["line"]), item["text"]] for item in formula_sample],
        )
    )
    if len(formula_rows) > len(formula_sample):
        lines.append(f"\n只展示前 {len(formula_sample)} 条，完整命中共 {len(formula_rows)} 条。")
    lines.append("")

    lines.append("## 兽王 / 伏魔 / 捕获机制初步结论")
    lines.append("")
    lines.append("- 兽王塔文本在单位字符串中可见，`n06N` 为兽王塔，`n06T` 为毁灭兽王；脚本中建造时会保存塔变量并可能替换为高阶形态。")
    lines.append("- 兽王抓怪触发技能 ID 是 `$41304D4E`，换成四字符码是 `A0MN`；相关判断和执行主要在 `BIS`、`BIT`、`BIV`、`BIY`、`BIb`。")
    lines.append("- 伏魔单位文本可见，`h05Z` 为伏魔；建造后脚本会生成/绑定英雄变量，成长变量可见为 `DR/DS/DT`。")
    lines.append("- 伏魔抓怪触发技能 ID 是 `$41304E46`，四字符码是 `A0NF`；相关判断和执行主要在 `BIl`、`BIm`、`BIo`。")
    lines.append("- 猎人塔也有捕获机制，技能 ID `$41305251` 即 `A0RQ`，相关函数是 `BW6`、`BW7`，会把目标改为玩家所有并设置 600 秒限时生命。")
    lines.append("- 宠物捕获/升级还有 `A0QV`，相关函数是 `qW/qX/qZ/qa`，和 `n085/n086/n08F` 三类宠物有关。")
    lines.append("")

    lines.append("## 下一步建议")
    lines.append("")
    lines.append("1. 优先继续解析 `war3map.j` 里 `BIS/BIT/BIY/BIl/BIm/BIo/BW6/BW7/qW/qX/qZ/qa`，把捕获条件、抓后攻击类型、伤害公式整理成结构化表。")
    lines.append("2. 同步解析 `war3map.w3a` 的自定义技能字段，给 `A0MN/A0NF/A0RQ/A0QV` 等技能补上按钮文本、范围、冷却、目标类型、基础数值。")
    lines.append("3. 再回头合并 `Units\\Unit*.slk`，把普通怪、Boss、特殊波次单位的静态生命/护甲/攻击字段补齐。")
    lines.append("4. 如果后续要追求完整文件名，需要换用更大的 Warcraft III MPQ 候选字典或外部 MPQ 工具；当前地图缺少 listfile，不能假装已经完整枚举。")
    lines.append("")

    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8-sig")


def main() -> int:
    parser = argparse.ArgumentParser(description="深度分析 Warcraft III 地图数据来源")
    parser.add_argument("map_path", type=Path)
    parser.add_argument("--out", type=Path, default=Path("输出_绿色循环圈数据"))
    args = parser.parse_args()

    mod = load_analyzer()
    map_path = args.map_path
    out_dir = args.out
    extracted_dir = out_dir / "extracted"
    out_dir.mkdir(parents=True, exist_ok=True)

    archive = mod.MpqArchive(map_path)
    candidates = build_candidates(mod)
    ok, failed, by_name = scan_candidate_files(archive, candidates)
    blocks = archive_block_rows(archive)
    named_indices = {row["block_index"] for row in ok + failed if row.get("block_index") != ""}
    unknown_blocks = [row for row in blocks if row["index"] not in named_indices]
    extracted_dir.mkdir(parents=True, exist_ok=True)
    for row in ok:
        safe_name = row["name"].replace("\\", "__").replace("/", "__").replace(":", "_")
        (extracted_dir / safe_name).write_bytes(archive.read_file(row["name"]))

    focus_specs = [
        ("war3map.w3u", ["war3map.w3u"]),
        ("war3map.w3a", ["war3map.w3a"]),
        ("war3map.w3t", ["war3map.w3t"]),
        ("war3map.w3b", ["war3map.w3b"]),
        ("war3map.w3q", ["war3map.w3q"]),
        ("war3map.wts", ["war3map.wts"]),
        ("war3map.j", ["war3map.j", "Scripts\\war3map.j"]),
        ("Units/*.slk", [name for name in candidates if name.lower().startswith("units\\") and name.lower().endswith(".slk")]),
        ("AbilityData.slk", ["Units\\AbilityData.slk", "AbilityData.slk"]),
        ("ItemData.slk", ["Units\\ItemData.slk", "ItemData.slk"]),
        ("UpgradeData.slk", ["Units\\UpgradeData.slk", "UpgradeData.slk"]),
        ("Splats", [name for name in candidates if name.lower().startswith("splats\\")]),
        ("Scripts", [name for name in candidates if name.lower().startswith("scripts\\")]),
        ("TriggerStrings", ["TriggerStrings.txt", "TriggerStrings\\TriggerStrings.txt", "UI\\TriggerStrings.txt"]),
    ]
    focus_rows = []
    for label, names in focus_specs:
        matched = [by_name.get(name) for name in names if by_name.get(name, {}).get("status") == "成功读取"]
        failed_matched = [by_name.get(name) for name in names if by_name.get(name, {}).get("status") == "命中但读取失败"]
        if matched:
            note = "; ".join(f"{row['name']} ({row['size']}字节)" for row in matched[:8])
            status = "存在并可读"
            block_index = ",".join(str(row["block_index"]) for row in matched[:8])
        elif failed_matched:
            note = "; ".join(f"{row['name']}: {row.get('error', '')}" for row in failed_matched[:5])
            status = "命中但读取失败"
            block_index = ",".join(str(row["block_index"]) for row in failed_matched[:5])
        else:
            note = "未在当前候选扫描中识别到"
            status = "未识别到"
            block_index = ""
        focus_rows.append({"name": label, "status": status, "block_index": block_index, "note": note})

    slk_summary: dict[str, dict] = {}
    txt_summary: dict[str, dict] = {}
    unit_name_hits: list[dict] = []
    for path in sorted(extracted_dir.glob("*.slk")):
        try:
            slk_summary[path.name] = parse_slk_file(mod, path)
        except Exception as exc:  # noqa: BLE001
            slk_summary[path.name] = {"rows": 0, "fields": 0, "top_fields": [f"解析失败: {exc}"]}

    for path in sorted(extracted_dir.glob("*.txt")):
        try:
            summary = parse_txt_file(mod, path)
            summary["note"] = ""
            txt_summary[path.name] = summary
            for item in summary.get("interesting", []):
                item["file"] = path.name
                unit_name_hits.append(item)
        except Exception as exc:  # noqa: BLE001
            txt_summary[path.name] = {"sections": 0, "note": f"解析失败: {exc}"}

    wts_path = extracted_dir / "war3map.wts"
    if wts_path.exists():
        try:
            wts_data = wts_path.read_bytes()
            wts = mod.parse_wts(wts_data)
            txt_summary["war3map.wts"] = {"sections": len(wts), "note": "TRIGSTR 字符串表"}
        except Exception as exc:  # noqa: BLE001
            txt_summary["war3map.wts"] = {"sections": 0, "note": f"解析失败: {exc}"}

    object_tables: dict[str, dict] = {}
    for obj_name in ["war3map.w3u", "war3map.w3a", "war3map.w3t", "war3map.w3b", "war3map.w3q", "war3map.w3h"]:
        if by_name.get(obj_name, {}).get("status") != "成功读取":
            continue
        try:
            object_tables[obj_name] = parse_w3_object_table(mod, archive.read_file(obj_name))
        except Exception as exc:  # noqa: BLE001
            object_tables[obj_name] = {
                "version": "解析失败",
                "original_count": "",
                "custom_count": "",
                "field_counts": [(clean_snippet(str(exc), 80), "")],
                "objects": [],
            }

    target_ability_ids = {
        "A0MN": "兽王抓怪",
        "A0NF": "伏魔抓怪",
        "A0RQ": "猎人塔捕获",
        "A0QV": "宠物捕获/升级",
        "A0MR": "兽王随从随机技能",
        "A0ML": "兽王随从随机技能",
        "A0JN": "兽王/伏魔随从随机技能",
        "A0MK": "兽王/伏魔随从随机技能",
        "A0PG": "兽王/伏魔随从随机技能",
        "A0MU": "兽王/伏魔随从随机技能",
        "A0MY": "兽王/伏魔随从随机技能",
        "A0MZ": "兽王/伏魔随从随机技能",
        "A0MM": "兽王/伏魔随从随机技能",
        "A0MV": "兽王/伏魔随从随机技能",
        "A0MW": "兽王/伏魔随从随机技能",
        "A0N1": "兽王/伏魔随从随机技能",
        "A0K9": "兽王/伏魔随从随机技能",
        "A05Q": "兽王/伏魔随从随机技能",
        "A0R7": "兽王/伏魔随从随机技能",
        "A0SO": "兽王/伏魔随从随机技能",
        "A0U7": "兽王/伏魔随从随机技能",
        "A0MT": "兽王/伏魔随从随机技能",
    }
    ability_hits: list[dict] = []
    for table_name, summary in object_tables.items():
        for obj in summary.get("objects", []):
            obj_id = obj.get("new_id") or obj.get("base_id")
            if obj_id in target_ability_ids:
                ability_hits.append(
                    {
                        "source": table_name,
                        "id": obj_id,
                        "where": obj.get("group", ""),
                        "summary": f"{target_ability_ids[obj_id]}，基础ID {obj.get('base_id', '')}，修改字段 {', '.join(obj.get('fields', [])[:12])}",
                    }
                )

    ability_slk_path = extracted_dir / "Units__AbilityData.slk"
    if ability_slk_path.exists():
        try:
            rows = mod.parse_slk(ability_slk_path)
            for row in rows.values():
                row_id = str(row.get("ID") or row.get("id") or row.get("alias") or row.get("code") or "")
                if row_id in target_ability_ids:
                    fields = []
                    for key in ["Name", "code", "DataA1", "DataB1", "DataC1", "Cool1", "Dur1", "HeroDur1", "Area1", "Rng1", "targs1"]:
                        if key in row:
                            fields.append(f"{key}={row[key]}")
                    ability_hits.append(
                        {
                            "source": "Units__AbilityData.slk",
                            "id": row_id,
                            "where": "SLK行",
                            "summary": f"{target_ability_ids[row_id]}；" + "；".join(fields[:10]),
                        }
                    )
        except Exception:
            pass

    jass_path = extracted_dir / "war3map.j"
    if not jass_path.exists():
        raise RuntimeError(f"未找到已解包脚本: {jass_path}")
    jass_text = jass_path.read_text(encoding="utf-8", errors="replace")
    jass_lines = jass_text.splitlines()
    keywords = ["兽王", "伏魔", "抓", "捕获", "攻击", "attack", "damage", "boss", "wave", "level", "unit", "ability", "item"]
    keyword_result = search_keywords(jass_lines, keywords)
    functions = extract_functions(jass_text)
    function_names = [
        "qW",
        "qX",
        "qZ",
        "qa",
        "BIS",
        "BIT",
        "BIV",
        "BIY",
        "BIb",
        "BIg",
        "BIh",
        "BIl",
        "BIm",
        "BIo",
        "BW6",
        "BW7",
        "x3",
        "BbV",
        "ye",
    ]
    function_rows = selected_function_summary(functions, function_names)
    formula_rows = find_formula_lines(jass_lines)

    write_file_list(
        out_dir / "文件清单.txt",
        map_path,
        archive,
        ok,
        failed,
        focus_rows,
        blocks,
    )
    write_analysis_report(
        out_dir / "数据来源分析.md",
        map_path,
        focus_rows,
        slk_summary,
        txt_summary,
        object_tables,
        keyword_result,
        function_rows,
        formula_rows,
        ability_hits,
        unit_name_hits,
        {
            "block_count": len(blocks),
            "ok_count": len(ok),
            "unknown_count": len(unknown_blocks),
        },
    )

    print(f"文件清单: {out_dir / '文件清单.txt'}")
    print(f"数据来源分析: {out_dir / '数据来源分析.md'}")
    print(f"成功读取命名文件: {len(ok)}")
    print(f"命中但读取失败: {len(failed)}")
    print(f"未命名/未识别数据块: {len(unknown_blocks)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
