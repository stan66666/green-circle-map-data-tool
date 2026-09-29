"""Inventory the three player pages without treating tooltip values as runtime proof."""
import argparse
import json
import re
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def audit(artifacts):
    version = read(artifacts / "version_info.json")
    profiles = read(artifacts / "player_profiles/player_profiles.json")
    result = {"version": version["mapVersion"], "mapHash": version["mapSha256"],
              "scope": "页面显示数据和来源覆盖统计；不等同于逐技能游戏实测", "categories": {}}
    assert profiles["map_sha256"] == result["mapHash"]
    for category in ("hero", "growth"):
        records = []
        towers = profiles[f"{category}_towers"]
        for tower in towers:
            module = read(artifacts / f"tower_database/{category}_towers/{tower['tower_id']}.json")
            assert module["map_sha256"] == result["mapHash"]
            by_id = {s["skill_id"]: s for s in module["skills"]}
            for skill in tower["skills"]:
                source = by_id[skill["skill_key"]]
                fields = source.get("comparison_fields", {})
                records.append({
                    "tower": tower["tower_name"], "towerId": tower["tower_id"],
                    "skill": skill["name"], "skillId": skill["skill_key"],
                    "actualData": source["actual_data"],
                    "reviewNotes": list(source.get("review_notes", [])) + [
                        f"{key}：{value}" for key, value in source['actual_data'].items()
                        if key != 'effect' and re.search(r'未解析|没有完整|需人工|来源冲突|玩家系数|尚未核实', str(value))
                    ],
                    "unresolvedFields": source.get("unresolved_fields", []),
                    "sources": source.get("sources", []),
                    "hasScriptEvidence": any(k.startswith("script.") or ":script." in k for k in fields),
                    "profileDifferences": {k: {"profile": skill.get(k), "mapData": v}
                        for k, v in source["actual_data"].items()
                        if k in skill and skill[k] != v},
                })
        result["categories"][category] = {
            "towerCount": len(towers), "skillCount": len(records),
            "reviewCount": sum(bool(r["reviewNotes"] or r["unresolvedFields"]) for r in records),
            "differentProfileCount": sum(bool(r["profileDifferences"]) for r in records),
            "records": records,
        }
    monsters = read(artifacts / "monsters/monster_repository.json")
    assert monsters["mapSha256"] == result["mapHash"]
    units = {c["monsterId"] for w in monsters["waves"] for c in w["candidates"]}
    abilities = {}
    def collect(value):
        if isinstance(value, dict):
            if "abilityId" in value and "actualEffectText" in value:
                key = json.dumps([value["abilityId"], value.get("scriptDamageEffects", [])], sort_keys=True)
                abilities[key] = value
            for child in value.values():
                collect(child)
        elif isinstance(value, list):
            for child in value:
                collect(child)
    collect(monsters)
    result["categories"]["monster"] = {
        "unitCount": len(units), "skillCount": len({v['abilityId'] for v in abilities.values()}),
        "skillVariantCount": len(abilities),
        "reviewCount": sum(bool(v.get("needsManualReview")) for v in abilities.values()),
        "missingActualEffectCount": sum(not v.get("actualEffectText") for v in abilities.values()),
        "records": list(abilities.values()),
    }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = audit(args.artifacts)
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "skill-data-audit.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    lines = [f"# {result['version']} 三页技能数据统计", "", result["scope"], "",
             f"地图 SHA256：{result['mapHash']}", "", "| 页面 | 单位/塔数量 | 技能数量 | 待核实技能记录 |", "|---|---:|---:|---:|"]
    for key, label in (("hero", "英雄塔"), ("growth", "成长塔"), ("monster", "怪物")):
        data = result["categories"][key]
        lines.append(f"| {label} | {data.get('towerCount', data.get('unitCount'))} | {data['skillCount']} | {data['reviewCount']} |")
    lines += ["", "怪物技能按能力编号去重；不同追加伤害方案单独统计待核实记录。", "",
              "字段有值不等于已完成脚本或实测核实。JSON 保留逐条来源、原显示与地图数据差异及待核实字段。", "",
              "## 塔技能待核实清单", ""]
    for key in ("hero", "growth"):
        for row in result["categories"][key]["records"]:
            if row["reviewNotes"] or row["unresolvedFields"]:
                lines.append(f"- {row['tower']} / {row['skill']}：{'；'.join(row['reviewNotes']) or '、'.join(row['unresolvedFields'])}")
    lines += ["", "## 怪物技能待核实清单", ""]
    for row in result['categories']['monster']['records']:
        if row.get('needsManualReview'):
            lines.append(f"- {row['name']}（{row['abilityId']}）：{row.get('actualEffectText') or '尚未生成实际效果文本，不能将原说明视为已核实数值。'}")
    lines += ["", "## 字段说明来源", "",
              "技能编号、各等级数值和绑定关系来自对应地图 raw 文件。补充的原生字段含义对照 [Warcraft III ability field constants](https://github.com/warcraft-iii/lib-enum/blob/master/abilityreallevelfield.lua)。未读取到的继承参数保持未解析，不能当作零值。"]
    (args.output / "skill-data-audit.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps({k: {f: v for f, v in d.items() if f != 'records'} for k, d in result['categories'].items()}))


if __name__ == "__main__":
    main()
