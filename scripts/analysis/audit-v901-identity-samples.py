#!/usr/bin/env python
from __future__ import annotations

import argparse
import gzip
import json
import re
from pathlib import Path
from typing import Any


SAMPLES = (
    ("新增字段误报", "h072", "解析器把技能 rawcode 当成召唤单位，生成了并不存在的关联单位字段；这是唯一含新增事实的塔对象，不是新增塔"),
    ("关联单位删除误报", "h035", "单位创建包装函数未展开，真实召唤单位丢失并触发错误回退"),
    ("关联单位删除误报", "h07E", "包装函数参数未还原，关联单位数据被错误替换"),
    ("删除式误报", "h00Z", "成长塔绑定经过状态变量转发，旧解析器未识别，整塔技能被漏掉"),
    ("删除式误报", "h01Y", "成长塔绑定经过状态变量转发，旧解析器未识别，整塔技能被漏掉"),
    ("删除式误报", "h02S", "成长塔绑定经过状态变量转发，旧解析器未识别，整塔技能被漏掉"),
    ("内容爆炸样本", "h093", "关联单位包装调用未展开，技能子对象发生大面积单边字段"),
    ("内容爆炸样本", "h05M", "英雄战斗形态未从包装调用恢复，形态字段和攻击数据发生单边变化"),
    ("内容爆炸样本", "h08B", "关联单位包装调用未展开，技能子对象发生大面积单边字段"),
    ("正常对照", "h006", "rawcode、技能关系和字段均稳定"),
    ("正常对照", "h098", "rawcode、技能关系和字段均稳定"),
)


def read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_graph(root: Path) -> dict[str, Any]:
    with gzip.open(root / "common_facts" / "common_fact_layer.json.gz", "rt", encoding="utf-8") as source:
        return json.load(source)


def normalize_name(value: str) -> str:
    return re.sub(r"\s+", "", value).strip()


def module_path(root: Path, rawcode: str) -> Path | None:
    index = read_json(root / "tower_database" / "index.json")
    for category in ("hero_towers", "growth_towers"):
        for entry in index.get(category, []):
            if entry.get("tower_id") == rawcode:
                return root / "tower_database" / str(entry["path"])
    return None


def side(root: Path, graph: dict[str, Any], rawcode: str) -> dict[str, Any] | None:
    entity_id = f"unit:{rawcode}"
    entity = next((item for item in graph["entities"] if item["id"] == entity_id), None)
    module = module_path(root, rawcode)
    if entity is None or module is None:
        return None
    document = read_json(module)
    tower = document["tower"]
    category = "英雄塔" if document.get("category") == "hero" else "成长塔"
    sources = {item["id"]: item for item in graph["sources"]}
    source_ids = list(entity.get("sourceIds", []))
    source_files = sorted({
        str(sources[source_id].get("sourceFile", ""))
        for source_id in source_ids
        if source_id in sources and sources[source_id].get("sourceFile")
    })
    category_relation = next((
        relation for relation in graph["relations"]
        if relation.get("type") == "category_contains_tower"
        and relation.get("toEntityId") == entity_id
    ), None)
    skill_relations = [
        relation for relation in graph["relations"]
        if relation.get("type") == "tower_has_skill"
        and relation.get("fromEntityId") == entity_id
    ]
    name_fact = next((
        fact for fact in graph["facts"]
        if fact.get("subjectId") == entity_id
        and fact.get("fieldPath") == "tower.actual.tower.name"
    ), None)
    related_units: set[str] = set()
    for skill in document.get("skills", []):
        for key in (skill.get("comparison_fields") or {}):
            match = re.match(r"related_unit:([^:]+):", key)
            if match:
                related_units.add(match.group(1))
    return {
        "entityId": entity_id,
        "canonicalId": entity_id,
        "rawcode": rawcode,
        "normalizedName": normalize_name(str(tower.get("tower_name", entity.get("name", "")))),
        "parentCategory": category,
        "sourceFile": [str(module.relative_to(root)), *source_files],
        "sourceIdentity": source_ids,
        "factKey": None if name_fact is None else {
            "id": name_fact["id"],
            "fieldPath": name_fact["fieldPath"],
        },
        "relationKey": {
            "category": None if category_relation is None else category_relation["id"],
            "towerHasSkill": [relation["id"] for relation in skill_relations],
        },
        "slot": None,
        "index": None,
        "generatedId": None,
        "comparisonKey": rawcode,
        "skillCount": len(document.get("skills", [])),
        "relatedUnitIds": sorted(related_units),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--old-artifact-root", type=Path, required=True)
    parser.add_argument("--new-artifact-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    old_root = args.old_artifact_root.resolve()
    new_root = args.new_artifact_root.resolve()
    old_graph = read_graph(old_root)
    new_graph = read_graph(new_root)
    samples = []
    for classification, rawcode, reason in SAMPLES:
        old = side(old_root, old_graph, rawcode)
        new = side(new_root, new_graph, rawcode)
        samples.append({
            "classification": classification,
            "rawcode": rawcode,
            "old": old,
            "new": new,
            "sameBusinessObject": bool(old and new and old["comparisonKey"] == new["comparisonKey"]),
            "finalMatchBasis": "tower_key = Warcraft unit rawcode；名称只用于显示，不参与主匹配",
            "whyOriginalComparisonFailed": reason,
        })

    output = {
        "schemaVersion": 1,
        "note": "新增/删除 50 是含结构字段变化的导航对象数，不是 50 座塔；原异常产物没有新增塔，只有删除式缺失和错误关联字段。",
        "samples": samples,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(args.output.resolve()), "samples": len(samples)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
