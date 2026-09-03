"""Read-only grouping of release uncertainty records by owning skill/mechanism."""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import gc
import gzip
import hashlib
import json
from pathlib import Path
from typing import Any


UNCERTAIN = {"unresolved", "conflicting", "inferred", "unsupported"}


def read_graph(root: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    if manifest["graphFile"] != "common_fact_layer.json.gz":
        raise ValueError("Unexpected graph filename")
    archive = (root / manifest["graphFile"]).read_bytes()
    if hashlib.sha256(archive).hexdigest() != manifest["archiveSha256"]:
        raise ValueError(f"Archive hash mismatch: {root}")
    raw = gzip.decompress(archive)
    if hashlib.sha256(raw).hexdigest() != manifest["graphSha256"]:
        raise ValueError(f"Graph hash mismatch: {root}")
    graph = json.loads(raw)
    if graph["mapSha256"] != manifest["mapSha256"]:
        raise ValueError(f"Map identity mismatch: {root}")
    for key in ("entities", "relations", "facts", "sourceArtifacts"):
        if len(graph[key]) != manifest["counts"][key]:
            raise ValueError(f"Count mismatch: {root} / {key}")
    artifact_root = root.parent.resolve()
    for artifact in graph["sourceArtifacts"]:
        path = (artifact_root / artifact["path"]).resolve()
        if not path.is_relative_to(artifact_root):
            raise ValueError("Source artifact outside map artifact root")
        if hashlib.sha256(path.read_bytes()).hexdigest() != artifact["sha256"]:
            raise ValueError(f"Source artifact hash mismatch: {path}")
    return graph, manifest


def group_index(graph: dict[str, Any]) -> tuple[dict[str, str], dict[str, Any]]:
    entities = {item["id"]: item for item in graph["entities"]}
    aliases = {key: key for key in entities}
    owners: dict[str, str] = {}
    ability_owners: dict[str, set[str]] = defaultdict(set)
    for relation in graph["relations"]:
        kind, start, end = (relation[key] for key in ("type", "fromEntityId", "toEntityId"))
        if kind == "tower_has_skill":
            owners[end] = start
            aliases[relation["id"]] = end
        elif kind in {"skill_binds_ability", "skill_has_level"}:
            aliases[relation["id"]] = start
            if kind == "skill_has_level":
                aliases[end] = start
            else:
                ability_owners[end].add(start)
        else:
            aliases[relation["id"]] = relation["id"]
            if kind == "unit_retains_ability":
                ability_owners[end].add(relation["id"])
    # Shared rawcodes are not enough to merge different towers' skills.
    for ability, skills in ability_owners.items():
        if len(skills) == 1:
            aliases[ability] = next(iter(skills))
    metadata: dict[str, Any] = {}
    for key, entity in entities.items():
        owner = entities.get(owners.get(key, ""), {})
        metadata[key] = {
            "name": entity["name"], "kind": entity["kind"],
            "ownerId": owner.get("id"), "ownerName": owner.get("name"),
            "sourceIds": entity["sourceIds"],
        }
    for relation in graph["relations"]:
        start, end = (entities[relation[key]] for key in ("fromEntityId", "toEntityId"))
        metadata[relation["id"]] = {
            "name": f'{start["name"]} -> {end["name"]}', "kind": relation["type"],
            "ownerId": start["id"], "ownerName": start["name"],
            "targetId": end["id"], "sourceIds": relation["sourceIds"],
        }
    return aliases, metadata


def mechanism(field: str, change_type: str = "fact") -> str:
    if field.startswith("association."):
        return "association"
    if change_type == "structure":
        return "binding"
    if field == "ability.description":
        return "description"
    return field.rsplit(".", 1)[-1].rsplit(":", 1)[-1]


def snapshot_fact(fact: dict[str, Any]) -> dict[str, Any]:
    result = {key: fact[key] for key in (
        "subjectId", "fieldPath", "status", "reviewReasons", "comparisonClass"
    )}
    result["value"] = fact.get("value", fact.get("values"))
    result["sourceIds"] = fact["sourceIds"]
    return result


def build_audit(project: Path, report: dict[str, Any]) -> dict[str, Any]:
    records = report["uncertainties"]
    signatures = [row["signature"] for row in records]
    if len(set(signatures)) != len(signatures):
        raise ValueError("Duplicate input signatures")
    if len(records) != report["summary"]["uncertainChanges"]:
        raise ValueError("Input uncertainty count mismatch")
    subjects = {row["subjectId"] for row in records}
    aliases_all: dict[str, set[str]] = defaultdict(set)
    snapshots: dict[str, Any] = {}
    manifests: list[dict[str, Any]] = []
    sources_by_version: dict[str, Any] = {}
    for map_info in report["maps"]:
        version = map_info["version"]
        root = project / "app_data/maps" / map_info["mapId"] / "artifacts/common_facts"
        graph, manifest = read_graph(root)
        aliases, metadata = group_index(graph)
        selected_groups = {aliases[key] for key in subjects if key in aliases}
        for subject in subjects:
            if subject in aliases:
                aliases_all[subject].add(aliases[subject])
        sources = {item["id"]: item for item in graph["sources"]}
        relevant_facts: dict[str, list[Any]] = defaultdict(list)
        relevant_objects: dict[str, list[Any]] = defaultdict(list)
        for fact in graph["facts"]:
            group = aliases.get(fact["subjectId"])
            if group in selected_groups and not fact["fieldPath"].startswith("artifact.raw/"):
                relevant_facts[group].append(snapshot_fact(fact))
        for item in graph["entities"] + graph["relations"]:
            group = aliases.get(item["id"])
            if group in selected_groups:
                relevant_objects[group].append(item)
        snapshots[version] = {
            "facts": relevant_facts, "objects": relevant_objects,
            "metadata": {key: metadata[key] for key in selected_groups},
            "aliases": {key: aliases[key] for key in subjects if key in aliases},
        }
        used_sources = {key for facts in relevant_facts.values() for fact in facts for key in fact["sourceIds"]}
        used_sources.update(key for objects in relevant_objects.values() for item in objects for key in item["sourceIds"])
        sources_by_version[version] = {key: sources[key] for key in sorted(used_sources)}
        manifests.append({"version": version, "mapId": map_info["mapId"], **manifest})
        print(f"Verified {version}", flush=True)
        del graph
        gc.collect()
    ambiguous = {key: sorted(values) for key, values in aliases_all.items() if len(values) != 1}
    if ambiguous:
        raise ValueError(f"Ambiguous historical ownership: {ambiguous}")
    if subjects - aliases_all.keys():
        raise ValueError(f"Unmapped subjects: {subjects - aliases_all.keys()}")
    groups: dict[str, Any] = {}
    for record in records:
        group_id = next(iter(aliases_all[record["subjectId"]]))
        group = groups.setdefault(group_id, {
            "id": group_id, "records": [], "history": {}, "mechanisms": [],
        })
        enriched = {**record, "mechanism": mechanism(record["fieldPath"], record["changeType"])}
        for side in ("baseline", "current"):
            version = record[f"{side}Version"]
            snapshot = snapshots[version]
            candidates = snapshot["facts"].get(group_id, []) if record["changeType"] == "fact" else snapshot["objects"].get(group_id, [])
            matched = [item for item in candidates if (
                (item.get("subjectId") == record["subjectId"] and item.get("fieldPath") == record["fieldPath"])
                if record["changeType"] == "fact" else item["id"] == record["subjectId"]
            )]
            if len(matched) > 1:
                raise ValueError(f"Non-unique record: {record['signature']}")
            enriched[f"{side}Evidence"] = matched[0] if matched else None
            expected_status = record.get(f"{side}Status")
            if record["changeType"] == "fact" and (matched[0]["status"] if matched else None) != expected_status:
                raise ValueError(f"Status mismatch: {record['signature']} / {side}")
        group["records"].append(enriched)
    latest_version = report["maps"][-1]["version"]
    for group_id, group in groups.items():
        group["mechanisms"] = sorted({row["mechanism"] for row in group["records"]})
        for version, snapshot in snapshots.items():
            if group_id in snapshot["metadata"]:
                group["metadata"] = snapshot["metadata"][group_id]
                group["history"][version] = {
                    "facts": snapshot["facts"].get(group_id, []),
                    "objects": snapshot["objects"].get(group_id, []),
                }
        latest = group["history"].get(latest_version)
        group["latestPresent"] = latest is not None
        group["latestUncertainFacts"] = [fact for fact in (latest or {}).get("facts", []) if (
            fact["status"] in UNCERTAIN and fact["comparisonClass"] == "player"
        )]
        group["historicalRecords"] = len(group["records"])
        group["latestUncertainObjects"] = [item for item in (latest or {}).get("objects", []) if item["status"] in UNCERTAIN]
    structural_group_count = len(groups)
    lineage_merges = merge_skill_lineages(groups)
    for group in groups.values():
        latest = group["history"].get(latest_version, {})
        group["latestFacts"] = [fact for fact in latest.get("facts", []) if (
            fact["fieldPath"].startswith(("skill.actual.", "ability.actual.", "association.", "ability.monster."))
            or fact["fieldPath"] in {"skill.expectedFields", "skill.reviewReasons"}
        )]
        group["history"] = {version: {
            "uncertainFieldCount": sum(fact["status"] in UNCERTAIN for fact in history["facts"]),
            "uncertainObjectCount": sum(item["status"] in UNCERTAIN for item in history["objects"]),
        } for version, history in group["history"].items()}
    if sum(group["historicalRecords"] for group in groups.values()) != len(records):
        raise ValueError("Lost records during grouping")
    return {
        "schemaVersion": 1, "latestVersion": latest_version,
        "scope": "Only the release uncertainty cohort; not a full latest-data quality inventory.",
        "grouping": "Owner skill via graph relations; same property is a mechanism facet. Values/levels/bound abilities retained, not assumed equivalent. Pet associations retain their relation identity.",
        "inputSummary": report["summary"], "manifests": manifests,
        "sourcesByVersion": sources_by_version, "lineageMerges": lineage_merges,
        "summary": {
            "inputRecords": len(records), "uniqueSubjects": len(subjects),
            "structuralGroups": structural_group_count,
            "skillOrAssociationGroups": len(groups),
            "mechanismFacets": sum(len(item["mechanisms"]) for item in groups.values()),
            "latestAbsentGroups": sum(not item["latestPresent"] for item in groups.values()),
            "latestWithUncertainPlayerFacts": sum(bool(item["latestUncertainFacts"]) for item in groups.values()),
            "statusTransitions": dict(Counter(f'{row["baselineStatus"] or "absent"} -> {row["currentStatus"] or "absent"}' for row in records)),
            "lostRecords": 0,
        },
        "groups": sorted(groups.values(), key=lambda item: item["id"]),
    }


def merge_skill_lineages(groups: dict[str, Any]) -> list[dict[str, Any]]:
    """Audit-only lineage: same owner/text/auxiliary binding, swapped primary rawcode."""
    fingerprints: dict[tuple[Any, ...], list[str]] = defaultdict(list)
    for key, group in groups.items():
        if group["metadata"]["kind"] != "skill":
            continue
        primary = f'ability:{key.rsplit(":", 1)[-1]}'
        bindings = {tuple(sorted(item["toEntityId"] for item in history["objects"] if item.get("type") == "skill_binds_ability" and item["toEntityId"] != primary)) for history in group["history"].values()}
        if len(bindings) == 1 and next(iter(bindings)):
            fingerprints[(group["metadata"]["ownerId"], group["metadata"]["name"], next(iter(bindings)))].append(key)
    merges = []
    for fingerprint, ids in fingerprints.items():
        if len(ids) != 2:
            continue
        first, second = (groups[key] for key in ids)
        if set(first["history"]) & set(second["history"]):
            continue
        if first["latestPresent"] == second["latestPresent"]:
            continue
        retained, removed = (first, second) if first["latestPresent"] else (second, first)
        old_history = list(removed["history"].values())[-1]
        new_history = list(retained["history"].values())[0]
        old_text = next((fact["value"] for fact in old_history["facts"] if fact["fieldPath"] == "skill.comparison.description"), None)
        new_text = next((fact["value"] for fact in new_history["facts"] if fact["fieldPath"] == "skill.comparison.description"), None)
        if not old_text or old_text != new_text:
            continue
        retained["records"].extend(removed["records"])
        retained["history"] = {**removed["history"], **retained["history"]}
        retained["historicalRecords"] += removed["historicalRecords"]
        retained["mechanisms"] = sorted(set(retained["mechanisms"]) | set(removed["mechanisms"]))
        merges.append({"oldGroupId": removed["id"], "currentGroupId": retained["id"], "ownerId": fingerprint[0], "name": fingerprint[1], "identicalAuxiliaryAbilities": fingerprint[2], "identicalBoundaryDescription": old_text, "coexistingVersions": []})
        del groups[removed["id"]]
    return merges


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--input", type=Path, default=Path("docs/audits/common-fact-release.json"))
    parser.add_argument("--output", type=Path, default=Path("docs/audits/common-fact-uncertainty-groups.json"))
    args = parser.parse_args()
    report_bytes = (args.project / args.input).read_bytes()
    result = build_audit(args.project, json.loads(report_bytes))
    result["generatedAt"] = datetime.now(timezone.utc).isoformat()
    result["inputSha256"] = hashlib.sha256(report_bytes).hexdigest()
    output = args.project / args.output
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
