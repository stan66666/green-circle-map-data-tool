#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Build the shared entity/relation/fact layer from runtime artifacts.

The layer is deliberately presentation-agnostic. Every source artifact receives
an integrity hash and a noise-reduced comparable hash, while known domain data is
also expanded into stable entities, relations, and facts. Later comparators can
therefore report concise semantic changes without silently losing unknown data.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parents[1]
SCHEMA_VERSION = 1
IDENTITY_VERSION = 1
BUILDER_VERSION = "9"
SEMANTIC_COVERAGE_STATUS = "diff_ready"

FACT_STATUSES = {"confirmed", "inferred", "conflicting", "unresolved", "unsupported"}
STATUS_PRIORITY = {
    "confirmed": 0,
    "inferred": 1,
    "unresolved": 2,
    "conflicting": 3,
    "unsupported": 4,
}
UNKNOWN_MARKERS = ("未找到", "未解析", "未核实", "无法确认", "需要人工核对", "证据不足", "疑似", "unknown", "unsupported", "unresolved")
CONFLICT_MARKERS = ("来源冲突", "不一致", "冲突")
VOLATILE_COMPARE_KEYS = {
    "map_sha256",
    "mapsha256",
    "parsedat",
    "generatedat",
    "source_line",
    "sourceline",
    "source_lines",
    "sourcelines",
    "source_file",
    "sourcefile",
    "sourcefiles",
    "source_files",
    "source_type",
    "sourcetype",
    "sources",
    "sourceevidence",
    "audit",
    "review",
    "review_notes",
    "reviewnotes",
    "needs_manual_review",
    "needsmanualreview",
    "expected_fields",
    "expectedfields",
}
LIST_IDENTITY_KEYS = (
    "id",
    "tower_id",
    "towerId",
    "skill_id",
    "skillId",
    "monsterId",
    "monster_id",
    "unitId",
    "unit_id",
    "abilityId",
    "ability_id",
    "itemId",
    "item_id",
    "sourceItemId",
    "source_item_id",
    "waveNumber",
    "wave_number",
    "scenario",
    "slot",
    "level",
    "label",
    "path",
    "name",
)


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=False) + "\n",
        encoding="utf-8",
    )


def write_gzip_json(path: Path, value: Any) -> tuple[str, str]:
    raw = canonical_json(value).encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    return hashlib.sha256(raw).hexdigest(), file_sha256(path)


def read_gzip_json(path: Path) -> dict[str, Any]:
    value = json.loads(gzip.decompress(path.read_bytes()).decode("utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"Compressed JSON root must be an object: {path}")
    return value


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def canonical_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def stable_hash(*parts: Any, length: int = 24) -> str:
    payload = "\x1f".join(canonical_json(part) for part in parts)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:length]


def list_item_identity(value: Any) -> tuple[str, str] | None:
    if not isinstance(value, dict):
        return None
    for key in LIST_IDENTITY_KEYS:
        raw = value.get(key)
        if raw is None or isinstance(raw, (dict, list)):
            continue
        text = str(raw).strip()
        if text:
            return key, text
    return None


def normalized_compare_payload(value: Any) -> Any:
    if isinstance(value, dict):
        semantic = value.get("semantic")
        projected_operation = (
            value.get("executionScope") == "conditional_operation_not_total_damage"
            and isinstance(semantic, dict)
            and isinstance(value.get("operations"), list)
            and isinstance(semantic.get("operations"), list)
            and len(value["operations"]) == len(semantic["operations"])
            and isinstance(value.get("conditions"), list)
            and isinstance(semantic.get("conditions"), list)
            and len(value["conditions"]) == len(semantic["conditions"])
            and all(
                isinstance(raw, dict) and isinstance(projected, dict)
                and set(raw) - {"source_line", "source_function"} == set(projected)
                for raw, projected in zip(value["operations"], semantic["operations"])
            )
        )
        result: dict[str, Any] = {}
        for key in sorted(value):
            normalized_key = re.sub(r"[^a-z0-9_]", "", str(key).lower())
            if normalized_key in VOLATILE_COMPARE_KEYS:
                continue
            # The raw spelling remains in provenance; compare its complete semantic projection once.
            if projected_operation and key in {"id", "conditions", "operations"}:
                continue
            result[str(key)] = normalized_compare_payload(value[key])
        return result
    if isinstance(value, list):
        normalized = [normalized_compare_payload(item) for item in value]
        identities = [list_item_identity(item) for item in normalized]
        if normalized and all(identity is not None for identity in identities):
            paired = zip(identities, normalized)
            return [
                item
                for _identity, item in sorted(
                    paired,
                    key=lambda pair: (pair[0], canonical_json(pair[1])),
                )
            ]
        return normalized
    return value


def comparable_sha256(value: Any) -> str:
    payload = canonical_json(normalized_compare_payload(value))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def raw_path_token(value: Any) -> str:
    return (
        str(value)
        .replace("%", "%25")
        .replace("~", "~0")
        .replace("/", "~1")
        .replace("=", "%3D")
        .replace("#", "%23")
    )


def compact(value: Any) -> str:
    return str(value or "").replace("\ufeff", "").strip()


def safe_identity(value: Any, fallback: str = "unknown") -> str:
    text = compact(value) or fallback
    cleaned = re.sub(r"[^0-9A-Za-z_.:-]+", "_", text).strip("_")
    if not cleaned:
        return f"{fallback}-{stable_hash(text, length=10)}"
    if cleaned != text:
        return f"{cleaned[:80]}-{stable_hash(text, length=10)}"
    return cleaned[:100]


def value_type(value: Any) -> str:
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int) and not isinstance(value, bool):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    if value is None:
        return "null"
    return "string"


def status_for(value: Any, review_reasons: Iterable[str] = (), inferred: bool = False) -> str:
    text = compact(value).lower()
    if "证据不足" in text or "unsupported" in text:
        return "unsupported"
    if any(marker in text for marker in CONFLICT_MARKERS):
        return "conflicting"
    if any(marker.lower() in text for marker in UNKNOWN_MARKERS):
        return "unresolved"
    return "inferred" if inferred else "confirmed"


def review_status(needs_review: bool, review_reasons: Iterable[str] = ()) -> str:
    reasons = " ".join(compact(item) for item in review_reasons).lower()
    if any(marker in reasons for marker in CONFLICT_MARKERS):
        return "conflicting"
    return "unresolved" if needs_review else "confirmed"


def merge_status(values: Iterable[str]) -> str:
    statuses = [value for value in values if value in FACT_STATUSES]
    return max(statuses, key=lambda item: STATUS_PRIORITY[item], default="confirmed")


def comparison_class(field_path: str) -> str:
    lowered = field_path.lower()
    tokens = re.sub(r"([a-z])([A-Z])", r"\1_\2", field_path).lower()
    if set(re.split(r"[^a-z0-9]+", tokens)) & {"source", "sources", "notes", "audit", "hash", "review"}:
        return "technical"
    if any(token in lowered for token in ("name", "category", "role", "presence", "identity")):
        return "structural"
    return "player"


def display_policy(field_path: str, classification: str) -> str:
    if classification == "technical":
        return "hidden"
    if any(
        token in field_path.lower()
        for token in ("attack", "damage", "interval", "range", "probability", "chance", "effect")
    ):
        return "summary"
    return "detail"


class GraphBuilder:
    def __init__(self, map_sha256: str) -> None:
        self.map_sha256 = map_sha256
        self._entities: dict[str, dict[str, Any]] = {}
        self._relations: dict[str, dict[str, Any]] = {}
        self._facts: dict[tuple[str, str, str], dict[str, Any]] = {}
        self._sources: dict[str, dict[str, Any]] = {}
        self._source_artifacts: dict[str, dict[str, Any]] = {}
        self.issues: list[str] = []
        self._lineage_links: dict[tuple, tuple] = {}
        self._aggregate_links: dict[tuple, list[tuple]] = {}
        self._reviewed_fields: dict[tuple, list[str]] = {}

    def add_source(
        self,
        *,
        source_type: str,
        source_file: str,
        source_line: Any = "",
        raw_field: Any = "",
        evidence_id: Any = "",
    ) -> str:
        identity = {
            "sourceType": compact(source_type) or "derived_artifact",
            "sourceFile": compact(source_file),
            "sourceLine": compact(source_line),
            "rawField": compact(raw_field),
            "evidenceId": compact(evidence_id),
        }
        source_id = f"source:{stable_hash(identity)}"
        self._sources.setdefault(source_id, {"id": source_id, **identity})
        return source_id

    def add_source_artifact(self, *, path: Path, relative_path: str, kind: str) -> str:
        payload = read_json(path)
        normalized_payload = normalized_compare_payload(payload)
        source_id = self.add_source(
            source_type="derived_artifact",
            source_file=relative_path,
        )
        artifact_id = f"artifact:{safe_identity(relative_path)}"
        entry = {
            "id": artifact_id,
            "kind": kind,
            "path": relative_path.replace("\\", "/"),
            "sha256": file_sha256(path),
            "comparableSha256": comparable_sha256(payload),
            "sourceId": source_id,
            "rawFactCount": 0,
        }
        self._source_artifacts[artifact_id] = entry
        self.add_entity(
            artifact_id,
            kind="source_artifact",
            native_id=relative_path,
            name=relative_path,
            roles=[kind],
            source_ids=[source_id],
        )
        self.add_fact(
            subject_kind="entity",
            subject_id=artifact_id,
            field_path="artifact.sha256",
            value=entry["sha256"],
            source_ids=[source_id],
            comparable=False,
            classification="technical",
            policy="hidden",
        )
        self.add_fact(
            subject_kind="entity",
            subject_id=artifact_id,
            field_path="artifact.comparableSha256",
            value=entry["comparableSha256"],
            source_ids=[source_id],
            classification="technical",
            policy="hidden",
        )
        self.add_fact(
            subject_kind="entity",
            subject_id=artifact_id,
            field_path="artifact.payloadDigest",
            value=entry["comparableSha256"],
            source_ids=[source_id],
            classification="technical",
            policy="hidden",
        )
        entry["rawFactCount"] = self.add_raw_coverage_facts(
            artifact_id=artifact_id,
            payload=normalized_payload,
            source_id=source_id,
        )
        return source_id

    def add_raw_coverage_facts(
        self,
        *,
        artifact_id: str,
        payload: Any,
        source_id: str,
    ) -> int:
        """Record every normalized source leaf so unknown changes remain visible."""
        fact_count = 0

        def visit(value: Any, tokens: list[str]) -> None:
            nonlocal fact_count
            if isinstance(value, dict):
                if not value:
                    value = {"$container": "empty_object"}
                else:
                    for key in sorted(value):
                        visit(value[key], [*tokens, raw_path_token(key)])
                    return
            elif isinstance(value, list):
                if not value:
                    value = {"$container": "empty_array"}
                else:
                    identity_counts: Counter[tuple[str, str]] = Counter()
                    for index, item in enumerate(value):
                        identity = list_item_identity(item)
                        if identity is None:
                            token = str(index)
                        else:
                            identity_counts[identity] += 1
                            suffix = (
                                f"#{identity_counts[identity]}"
                                if identity_counts[identity] > 1
                                else ""
                            )
                            token = (
                                f"@{raw_path_token(identity[0])}="
                                f"{raw_path_token(identity[1])}{suffix}"
                            )
                        visit(item, [*tokens, token])
                    return
            elif value is None:
                value = {"$value": "null"}
            elif value == "":
                value = {"$value": "empty_string"}

            field_path = "artifact.raw/" + "/".join(tokens)
            self.add_fact(
                subject_kind="entity",
                subject_id=artifact_id,
                field_path=field_path,
                value=value,
                source_ids=[source_id],
                status="confirmed",
                comparable=True,
                classification="technical",
                policy="hidden",
            )
            fact_count += 1

        visit(payload, [])
        return fact_count

    def add_entity(
        self,
        entity_id: str,
        *,
        kind: str,
        native_id: Any = "",
        name: Any = "",
        roles: Iterable[str] = (),
        source_ids: Iterable[str] = (),
        status: str = "confirmed",
    ) -> str:
        if not entity_id:
            raise ValueError("Entity id cannot be empty")
        current = self._entities.setdefault(
            entity_id,
            {
                "id": entity_id,
                "kind": kind,
                "nativeId": compact(native_id),
                "name": compact(name),
                "aliases": set(),
                "roles": set(),
                "status": status,
                "sourceIds": set(),
            },
        )
        if current["kind"] != kind and kind not in current["roles"]:
            current["roles"].add(kind)
        incoming_name = compact(name)
        names = {current["name"], incoming_name, *current["aliases"]} - {""}
        if names:
            current["name"] = min(names)
            current["aliases"] = names - {current["name"]}
        current["roles"].update(compact(item) for item in roles if compact(item))
        current["sourceIds"].update(source_ids)
        current["status"] = merge_status([current["status"], status])
        return entity_id

    def add_relation(
        self,
        *,
        relation_type: str,
        from_entity_id: str,
        to_entity_id: str,
        qualifier: Any = "",
        source_ids: Iterable[str] = (),
        status: str = "confirmed",
    ) -> str:
        relation_id = f"relation:{stable_hash(from_entity_id, relation_type, to_entity_id, compact(qualifier))}"
        current = self._relations.setdefault(
            relation_id,
            {
                "id": relation_id,
                "type": relation_type,
                "fromEntityId": from_entity_id,
                "toEntityId": to_entity_id,
                "qualifier": compact(qualifier),
                "status": status,
                "sourceIds": set(),
            },
        )
        current["sourceIds"].update(source_ids)
        current["status"] = merge_status([current["status"], status])
        return relation_id

    def add_fact(
        self,
        *,
        subject_kind: str,
        subject_id: str,
        field_path: str,
        value: Any,
        source_ids: Iterable[str] = (),
        status: str | None = None,
        review_reasons: Iterable[str] = (),
        comparable: bool = True,
        classification: str | None = None,
        policy: str | None = None,
    ) -> None:
        # Empty collections, empty strings, null and zero are different states.
        # Null is an unresolved observation, never a confirmed gameplay removal.
        if subject_kind not in {"entity", "relation"}:
            raise ValueError(f"Unsupported fact subject kind: {subject_kind}")
        reasons = sorted({compact(item) for item in review_reasons if compact(item)})
        resolved_status = status or ("unresolved" if value is None else status_for(value, reasons))
        key = (subject_kind, subject_id, field_path)
        entry = self._facts.setdefault(
            key,
            {
                "observations": {},
                "sourceIds": set(),
                "statuses": set(),
                "reviewReasons": set(),
                "comparable": comparable,
                "comparisonClass": classification or comparison_class(field_path),
                "displayPolicy": policy or display_policy(
                    field_path, classification or comparison_class(field_path)
                ),
            },
        )
        canonical = canonical_json(value)
        entry["observations"].setdefault(canonical, value)
        entry["sourceIds"].update(source_ids)
        entry["statuses"].add(resolved_status)
        entry["reviewReasons"].update(reasons)
        entry["comparable"] = bool(entry["comparable"] and comparable)

    def add_flat_facts(
        self,
        *,
        subject_kind: str,
        subject_id: str,
        prefix: str,
        value: Any,
        source_ids: Iterable[str] = (),
        status: str | None = None,
        review_reasons: Iterable[str] = (),
        comparable: bool = True,
    ) -> None:
        if isinstance(value, dict) and value:
            for key in sorted(value):
                child_prefix = f"{prefix}.{key}" if prefix else str(key)
                self.add_flat_facts(
                    subject_kind=subject_kind,
                    subject_id=subject_id,
                    prefix=child_prefix,
                    value=value[key],
                    source_ids=source_ids,
                    status=status,
                    review_reasons=review_reasons,
                    comparable=comparable,
                )
            return
        if isinstance(value, list) and any(isinstance(item, (dict, list)) for item in value):
            self.add_fact(
                subject_kind=subject_kind,
                subject_id=subject_id,
                field_path=prefix,
                value=value,
                source_ids=source_ids,
                status=status,
                review_reasons=review_reasons,
                comparable=comparable,
            )
            return
        self.add_fact(
            subject_kind=subject_kind,
            subject_id=subject_id,
            field_path=prefix,
            value=value,
            source_ids=source_ids,
            status=status,
            review_reasons=review_reasons,
            comparable=comparable,
        )

    def document(self) -> dict[str, Any]:
        entities: list[dict[str, Any]] = []
        for entity_id in sorted(self._entities):
            item = self._entities[entity_id]
            entities.append(
                {
                    "id": item["id"],
                    "kind": item["kind"],
                    "nativeId": item["nativeId"],
                    "name": item["name"],
                    "aliases": sorted(item["aliases"]),
                    "roles": sorted(item["roles"]),
                    "status": item["status"],
                    "sourceIds": sorted(item["sourceIds"]),
                }
            )

        relations: list[dict[str, Any]] = []
        for relation_id in sorted(self._relations):
            item = self._relations[relation_id]
            relations.append({**item, "sourceIds": sorted(item["sourceIds"])})

        facts: list[dict[str, Any]] = []
        for (subject_kind, subject_id, field_path), item in sorted(self._facts.items()):
            observations = [item["observations"][key] for key in sorted(item["observations"])]
            statuses = list(item["statuses"])
            fact_status = "conflicting" if len(observations) > 1 else merge_status(statuses)
            fact = {
                "id": f"fact:{stable_hash(subject_kind, subject_id, field_path)}",
                "subjectKind": subject_kind,
                "subjectId": subject_id,
                "fieldPath": field_path,
                "valueType": value_type(observations[0]) if len(observations) == 1 else "multiple",
                "status": fact_status,
                "comparable": item["comparable"],
                "comparisonClass": item["comparisonClass"],
                "displayPolicy": item["displayPolicy"],
                "sourceIds": sorted(item["sourceIds"]),
                "reviewReasons": sorted(item["reviewReasons"]),
            }
            if len(observations) == 1:
                fact["value"] = observations[0]
            else:
                fact["values"] = observations
                fact["reviewReasons"] = sorted(
                    {*fact["reviewReasons"], "同一稳定字段观察到多个不同值"}
                )
            reviewed_sources = self._reviewed_fields.get((subject_kind, subject_id, field_path))
            if reviewed_sources:
                fact['reviewedExecution'] = {'mapSha256': self.map_sha256, 'sourceIds': reviewed_sources}
            facts.append(fact)

        status_counts = Counter(item["status"] for item in facts)
        attach_minimal_lineage(facts, entities, relations)
        by_key = {(f["subjectKind"], f["subjectId"], f["fieldPath"]): f for f in facts}
        for child_key, parent_key in sorted(self._lineage_links.items()):
            child, parent = by_key.get(child_key), by_key.get(parent_key)
            if child and parent:
                # The source binding proves which engine field produced this
                # projection; it does not merge different level/form subjects.
                proof = ('derived_map_description_effect' if child['fieldPath'].endswith('.effect')
                         and parent['fieldPath'].endswith('.description') else 'bound_map_description_projection'
                         if parent['fieldPath'].endswith('.description') else 'bound_ability_level_engine_field')
                child["lineage"] = {"semanticEventId": parent["id"], "role": "projection", "derivedFrom": [parent["id"]], "proof": proof}
                parent["lineage"] = {"semanticEventId": parent["id"], "role": "canonical", "derivedFrom": [], "proof": proof}
        for child_key, parent_keys in sorted(self._aggregate_links.items()):
            child = by_key.get(child_key)
            parents = [by_key.get(key) for key in parent_keys]
            if child and parents and all(parents):
                child["lineage"] = {"semanticEventId": child["id"], "role": "aggregate", "derivedFrom": sorted(parent["id"] for parent in parents), "proof": "bound_engine_level_values_renderer"}
        kind_counts = Counter(item["kind"] for item in entities)
        relation_counts = Counter(item["type"] for item in relations)
        artifact_kind_counts = Counter(item["kind"] for item in self._source_artifacts.values())
        coverage = {
            "coverageScope": "normalized_runtime_artifacts",
            "originalMapCoverageComplete": False,
            "uninterpretedSourceRegions": ["JASS call graph and unrecognized functions", "unextracted archive members", "unknown trigger/target/branch bindings"],
            "sourceCoverageComplete": not self.issues,
            "semanticCoverageStatus": SEMANTIC_COVERAGE_STATUS,
            "sourceArtifactCount": len(self._source_artifacts),
            "sourceArtifactKindCounts": dict(sorted(artifact_kind_counts.items())),
            "entityCount": len(entities),
            "entityKindCounts": dict(sorted(kind_counts.items())),
            "relationCount": len(relations),
            "relationTypeCounts": dict(sorted(relation_counts.items())),
            "factCount": len(facts),
            "factStatusCounts": {
                status: status_counts.get(status, 0)
                for status in ("confirmed", "inferred", "conflicting", "unresolved", "unsupported")
            },
            "comparableFactCount": sum(1 for item in facts if item["comparable"]),
            "rawCoverageArtifactCount": sum(
                1 for item in self._source_artifacts.values() if item.get("rawFactCount", 0) > 0
            ),
            "rawCoverageFactCount": sum(
                int(item.get("rawFactCount", 0)) for item in self._source_artifacts.values()
            ),
            "issues": sorted(set(self.issues)),
            "rules": [
                "Every source artifact has an integrity hash and a noise-reduced comparable hash.",
                "Unresolved or conflicting facts are never treated as confirmed.",
                "Source coordinates are provenance and do not alter semantic comparable hashes.",
                "A future comparator must explain every changed comparable artifact hash with facts or mark it unresolved.",
                "Every normalized source leaf is retained as a hidden raw fact for lossless diff coverage.",
            ],
        }
        return {
            "schemaVersion": SCHEMA_VERSION,
            "identityVersion": IDENTITY_VERSION,
            "builderVersion": BUILDER_VERSION,
            "interpretationVersion": "phase1-1",
            "mapSha256": self.map_sha256,
            "generatedFrom": "normalized_runtime_artifacts",
            "sourceArtifacts": [self._source_artifacts[key] for key in sorted(self._source_artifacts)],
            "sources": [self._sources[key] for key in sorted(self._sources)],
            "entities": entities,
            "relations": relations,
            "facts": facts,
            "coverage": coverage,
        }


def attach_minimal_lineage(facts, entities, relations):
    """Bounded lineage, using stable field identity and exact value equality.

    No name/numeric-skeleton matching. Different forms, levels and conditions
    keep their own subjects. Raw leaves stay evidence and are never added to a
    semantic total. Unproven aliases deliberately remain independent.
    """
    by_key = {(f["subjectKind"], f["subjectId"], f["fieldPath"]): f for f in facts}
    for fact in facts:
        path = fact["fieldPath"]
        value = fact.get("values", fact.get("value"))
        state = "unknown" if fact["status"] != "confirmed" or value is None else "not_applicable" if isinstance(value, str) and "不适用" in value else "empty" if value in ("", [], {}) else "known"
        if isinstance(value, str) and re.search(r'无法确认|未提取到|未核实|未解析|需核对|需要核对|证据不足|玩家系数|未知|unsupported|unresolved', value, re.I):
            state = 'unknown'
        fact["knowledgeState"] = state
        role = "raw" if path.startswith("artifact.") else "canonical"
        parent = None
        projection = re.match(r"^(skill|tower)\.comparison\.(.+)$", path)
        if projection:
            candidate = by_key.get((fact["subjectKind"], fact["subjectId"], f"{projection[1]}.actual.{projection[2]}"))
            if candidate and canonical_json(candidate.get("values", candidate.get("value"))) == canonical_json(value) and candidate["status"] == fact["status"]:
                parent, role = candidate, "projection"
        if path in {"level.summary_lines", "level.key", "level.label"}:
            role = "aggregate"
        fact["lineage"] = {
            "semanticEventId": parent["id"] if parent else fact["id"],
            "role": role, "derivedFrom": [parent["id"]] if parent else [],
            "proof": "same_subject_same_field_exact_value" if parent else "stable_subject_and_field",
        }
        if parent:
            parent["lineage"] = {"semanticEventId": parent["id"], "role": "canonical", "derivedFrom": [], "proof": "same_subject_same_field_exact_value"}
    entity_by_id = {entity["id"]: entity for entity in entities}
    for fact in facts:
        if fact['fieldPath'] != 'tower.display.attackInterval':
            continue
        parent = by_key.get((fact['subjectKind'], fact['subjectId'], 'tower.actual.unit.attack_interval'))
        if parent and compact(fact.get('value')) == compact(parent.get('value')) + ' 秒':
            fact['lineage'] = {'semanticEventId': parent['id'], 'role': 'projection', 'derivedFrom': [parent['id']], 'proof': 'bound_unit_interval_seconds_renderer'}
            parent['lineage'] = {'semanticEventId': parent['id'], 'role': 'canonical', 'derivedFrom': [], 'proof': 'bound_unit_interval_seconds_renderer'}
    # The root form interval is weapon slot 1, by the extractor's schema. Slot
    # 2 and other forms never inherit this alias by coincidentally equal values.
    for fact in facts:
        slot = re.fullmatch(r'tower.actual.(unit.form:[^:]+):weapon:1:(.+)', fact['fieldPath'])
        if not slot:
            continue
        parent = by_key.get((fact['subjectKind'], fact['subjectId'], f'tower.actual.{slot[1]}:{slot[2]}'))
        if parent and parent['status'] == fact['status'] and canonical_json(parent.get('value')) == canonical_json(fact.get('value')):
            fact['lineage'] = {'semanticEventId': parent['id'], 'role': 'projection', 'derivedFrom': [parent['id']], 'proof': 'bound_main_weapon_slot_1'}
            parent['lineage'] = {'semanticEventId': parent['id'], 'role': 'canonical', 'derivedFrom': [], 'proof': 'bound_main_weapon_slot_1'}
    for fact in facts:
        tower_leaf = re.fullmatch(r"artifact\.raw/tower/actual_fields/(.+)", fact["fieldPath"])
        artifact = entity_by_id.get(fact["subjectId"], {})
        if tower_leaf and artifact.get("nativeId", "").startswith("tower_database/"):
            tower_id = Path(artifact["nativeId"]).stem
            target = by_key.get(("entity", f"unit:{tower_id}", f"tower.actual.{tower_leaf[1]}"))
            if target and canonical_json(target.get("values", target.get("value"))) == canonical_json(fact.get("values", fact.get("value"))):
                fact["lineage"] = {"semanticEventId": target["lineage"]["semanticEventId"], "role": "raw", "derivedFrom": [target["id"]], "proof": "normalized_leaf_of_bound_unit_form_field"}
        match = re.fullmatch(r"artifact\.raw/skills/@skill_id=([^/]+)/(actual_data|comparison_fields)/([^/]+)", fact["fieldPath"])
        artifact = entity_by_id.get(fact["subjectId"], {})
        if not match or not artifact.get("nativeId", "").startswith("tower_database/"):
            continue
        tower_id = Path(artifact["nativeId"]).stem
        skill_id, source_kind, field = match.groups()
        subject = f"skill:{tower_id}:{safe_identity(skill_id)}"
        prefix = "actual" if source_kind == "actual_data" else "comparison"
        target = by_key.get(("entity", subject, f"skill.{prefix}.{field}"))
        if target and canonical_json(target.get("values", target.get("value"))) == canonical_json(fact.get("values", fact.get("value"))):
            fact["lineage"] = {"semanticEventId": target["lineage"]["semanticEventId"], "role": "raw", "derivedFrom": [target["id"]], "proof": "normalized_leaf_of_stable_subject_field"}


def skill_sources(builder: GraphBuilder, skill: dict[str, Any], fallback_source_id: str) -> list[str]:
    source_ids: list[str] = []
    for source in skill.get("sources") or []:
        if not isinstance(source, dict):
            continue
        source_ids.append(
            builder.add_source(
                source_type=compact(source.get("source_type")) or "map_source",
                source_file=compact(source.get("source_file")),
                source_line=source.get("source_line", ""),
                raw_field=source.get("raw_field", ""),
                evidence_id=source.get("evidence_id", ""),
            )
        )
    return sorted(set(source_ids)) or [fallback_source_id]


def add_tower_module(
    builder: GraphBuilder,
    module: dict[str, Any],
    category: str,
    artifact_source_id: str,
) -> None:
    tower = module.get("tower") or {}
    tower_id = compact(tower.get("tower_id"))
    if not tower_id:
        raise ValueError("Tower module is missing tower_id")
    tower_entity_id = f"unit:{tower_id}"
    builder.add_entity(
        tower_entity_id,
        kind="unit",
        native_id=tower_id,
        name=tower.get("tower_name"),
        roles=["tower", f"tower:{category}"],
        source_ids=[artifact_source_id],
    )
    category_entity_id = f"tower-category:{category}"
    builder.add_entity(
        category_entity_id,
        kind="tower_category",
        native_id=category,
        name=category,
        roles=["tower_category"],
        source_ids=[artifact_source_id],
    )
    builder.add_relation(
        relation_type="category_contains_tower",
        from_entity_id=category_entity_id,
        to_entity_id=tower_entity_id,
        source_ids=[artifact_source_id],
    )
    builder.add_fact(
        subject_kind="entity",
        subject_id=tower_entity_id,
        field_path="tower.category",
        value=category,
        source_ids=[artifact_source_id],
    )
    builder.add_flat_facts(
        subject_kind="entity",
        subject_id=tower_entity_id,
        prefix="tower.actual",
        value=tower.get("actual_fields") or {},
        source_ids=[artifact_source_id],
    )
    builder.add_flat_facts(
        subject_kind="entity",
        subject_id=tower_entity_id,
        prefix="tower.display",
        value=tower.get("stats") or {},
        source_ids=[artifact_source_id],
    )
    runtime_by_role: dict[str, list[dict]] = defaultdict(list)
    runtime_sources: dict[str, list[str]] = defaultdict(list)
    for mechanism in tower.get("runtime_mechanisms", []):
        role = mechanism["role"]
        runtime_by_role[role].append({"event": mechanism["event"], **mechanism["semantic"]})
        runtime_sources[role].append(builder.add_source(
            source_type="shared_tower_execution", source_file=mechanism["source_file"],
            source_line=mechanism["source_line"], raw_field=role,
        ))
    for role, values in runtime_by_role.items():
        builder.add_fact(
            subject_kind="entity", subject_id=tower_entity_id, field_path=f"tower.mechanisms.{role}",
            value=values, source_ids=[artifact_source_id, *runtime_sources[role]], status="inferred",
            comparable=False, classification="technical", policy="hidden",
            review_reasons=["共用战斗执行函数；保留各条件分支，不合并成单一总伤害"],
        )
    if tower.get("runtime_mechanisms"):
        builder.add_fact(
            subject_kind="entity", subject_id=tower_entity_id,
            field_path="tower.mechanismSource", value=tower["runtime_mechanisms"],
            source_ids=[artifact_source_id], comparable=False, classification="technical", policy="hidden",
        )

    for skill_index, skill in enumerate(module.get("skills") or []):
        if not isinstance(skill, dict):
            builder.issues.append(f"{tower_id}: non-object skill at index {skill_index}")
            continue
        skill_id = compact(skill.get("skill_id")) or f"index-{skill_index}"
        skill_entity_id = f"skill:{tower_id}:{safe_identity(skill_id)}"
        review_reasons = [compact(item) for item in skill.get("review_notes") or [] if compact(item)]
        source_ids = skill_sources(builder, skill, artifact_source_id)
        for decision in skill.get("source_decisions", []):
            source_ids.append(builder.add_source(
                source_type=decision["sourceKind"], source_file="tools/skill_source_decisions.py",
                raw_field=decision["field"], evidence_id=f"{tower_id}:{skill_id}:{decision['date']}",
            ))
        skill_status = review_status(bool(skill.get("needs_manual_review")), review_reasons)
        builder.add_entity(
            skill_entity_id,
            kind="skill",
            native_id=skill_id,
            name=skill.get("name"),
            roles=["tower_skill"],
            source_ids=source_ids,
            status=skill_status,
        )
        builder.add_relation(
            relation_type="tower_has_skill",
            from_entity_id=tower_entity_id,
            to_entity_id=skill_entity_id,
            qualifier=skill_id,
            source_ids=source_ids,
            status=skill_status,
        )
        comparison_fields = dict(skill.get("comparison_fields") or {})
        field_origins = skill.get('field_origins') or {}
        for key, origin in field_origins.items():
            if origin != 'reviewed_script':
                continue
            witnesses = [sid for sid in source_ids if builder._sources[sid]['sourceType'] == 'reviewed_script_calculation'
                         and builder._sources[sid]['rawField'] == key and builder._sources[sid]['sourceLine']]
            if witnesses:
                for prefix in ('actual', 'comparison'):
                    builder._reviewed_fields[('entity', skill_entity_id, f'skill.{prefix}.{key}')] = witnesses
        script_fingerprint = comparison_fields.pop("script.fingerprint", "")
        # Per-ability projections support provenance and detail display, while
        # the top-level semantic field is the canonical business value.  When
        # both exist, comparing both would report the same change twice and can
        # expose source representation differences as gameplay changes.
        for field_key in list(comparison_fields):
            nested = re.fullmatch(r"ability:[^:]+:(.+)", field_key)
            if nested and nested.group(1) in comparison_fields:
                comparison_fields.pop(field_key)
        builder.add_flat_facts(
            subject_kind="entity",
            subject_id=skill_entity_id,
            prefix="skill.comparison",
            value=comparison_fields,
            source_ids=[artifact_source_id],
        )
        # Tooltip-derived sentences are source-text projections, never an
        # independent executed effect. Keep the evidence and explicit lineage.
        if field_origins.get('effect') == 'description_projection' and 'description' in comparison_fields:
            for prefix in ('actual', 'comparison'):
                builder._lineage_links[('entity', skill_entity_id, f'skill.{prefix}.effect')] = (
                    'entity', skill_entity_id, 'skill.comparison.description')
        builder.add_fact(
            subject_kind="entity",
            subject_id=skill_entity_id,
            field_path="skill.provenance.scriptFingerprint",
            value=script_fingerprint,
            source_ids=[artifact_source_id],
            comparable=False,
            classification="technical",
            policy="hidden",
        )
        builder.add_flat_facts(
            subject_kind="entity",
            subject_id=skill_entity_id,
            prefix="skill.actual",
            value=skill.get("actual_data") or {},
            source_ids=[artifact_source_id, *source_ids],
        )
        builder.add_fact(
            subject_kind="entity", subject_id=skill_entity_id,
            field_path="skill.sourceDecisions", value=skill.get("source_decisions", []),
            source_ids=source_ids, comparable=False, classification="technical", policy="hidden",
        )
        builder.add_fact(
            subject_kind="entity",
            subject_id=skill_entity_id,
            field_path="skill.expectedFields",
            value=skill.get("expected_fields") or [],
            source_ids=[artifact_source_id],
            comparable=False,
        )
        contract = skill.get("mechanism_contract") or {}
        builder.add_fact(
            subject_kind="entity", subject_id=skill_entity_id,
            field_path="skill.mechanismRoles", value=contract.get("roles", []),
            source_ids=[artifact_source_id, *source_ids], status="inferred", classification="structural",
        )
        grouped_mechanisms: dict[str, list[dict]] = defaultdict(list)
        mechanism_sources: dict[str, list[str]] = defaultdict(list)
        for mechanism in contract.get("mechanisms", []):
            role = mechanism["role"]
            grouped_mechanisms[role].append({
                "abilityId": mechanism["abilityId"], "bindingRole": mechanism["bindingRole"],
                "event": mechanism["event"], **mechanism["semantic"],
            })
            mechanism_sources[role].append(builder.add_source(
                source_type="script_operation", source_file=mechanism["source_file"],
                source_line=mechanism["source_line"], raw_field=role,
            ))
        for role, values in grouped_mechanisms.items():
            builder.add_fact(
                subject_kind="entity", subject_id=skill_entity_id,
                field_path=f"skill.mechanisms.{role}", value=values,
                source_ids=[artifact_source_id, *mechanism_sources[role]], status="inferred",
                comparable=False, classification="technical", policy="hidden",
                review_reasons=["条件操作已提取；不等于完整执行图或总伤害"],
            )
        builder.add_fact(
            subject_kind="entity", subject_id=skill_entity_id,
            field_path="skill.mechanismSource", value=contract,
            source_ids=source_ids, comparable=False, classification="technical", policy="hidden",
        )
        builder.add_fact(
            subject_kind="entity",
            subject_id=skill_entity_id,
            field_path="skill.reviewReasons",
            value=review_reasons,
            source_ids=source_ids,
            status=skill_status,
            comparable=False,
            classification="technical",
            policy="hidden",
        )

        label_counts: Counter[str] = Counter()
        for level_index, level in enumerate(skill.get("player_levels") or []):
            if not isinstance(level, dict):
                continue
            label = compact(level.get("label")) or f"index-{level_index}"
            label_counts[label] += 1
            occurrence = label_counts[label]
            stable_level_key = compact(level.get("key"))
            level_identity = stable_level_key or f"{label}:{occurrence}"
            level_entity_id = (
                f"skill-level:{tower_id}:{safe_identity(skill_id)}:"
                f"{safe_identity(level_identity)}"
            )
            builder.add_entity(
                level_entity_id,
                kind="skill_level",
                native_id=f"{skill_id}:{level_identity}",
                name=label,
                roles=["tower_skill_level"],
                source_ids=source_ids,
                status=skill_status,
            )
            builder.add_relation(
                relation_type="skill_has_level",
                from_entity_id=skill_entity_id,
                to_entity_id=level_entity_id,
                qualifier=level_identity,
                source_ids=source_ids,
                status=skill_status,
            )
            builder.add_flat_facts(
                subject_kind="entity",
                subject_id=level_entity_id,
                prefix="level",
                value=level,
                source_ids=[artifact_source_id],
            )
            texts = level.get('descriptions') or []
            description = comparison_fields.get('description', '')
            if texts and all(compact(text) and compact(text) in compact(description) for text in texts):
                builder._lineage_links[('entity', level_entity_id, 'level.descriptions')] = (
                    'entity', skill_entity_id, 'skill.comparison.description')
            # The rendered summary and identity helpers are projections of
            # level facts, not independent gameplay facts.  Keep them for
            # provenance while excluding them from business comparison.
            for field_path in ("level.summary_lines", "level.key", "level.label"):
                builder.add_fact(
                    subject_kind="entity",
                    subject_id=level_entity_id,
                    field_path=field_path,
                    value=level.get(field_path.removeprefix("level.")),
                    source_ids=[artifact_source_id],
                    comparable=False,
                    classification="technical",
                    policy="hidden",
                )

        for ability in skill.get("abilities") or []:
            if not isinstance(ability, dict):
                continue
            ability_id = compact(ability.get("ability_id"))
            if not ability_id:
                continue
            ability_entity_id = f"ability:{ability_id}"
            builder.add_entity(
                ability_entity_id,
                kind="ability",
                native_id=ability_id,
                name=ability.get("name"),
                roles=["bound_ability"],
                source_ids=source_ids,
                status=skill_status,
            )
            ability_relation_id = builder.add_relation(
                relation_type="skill_binds_ability",
                from_entity_id=skill_entity_id,
                to_entity_id=ability_entity_id,
                qualifier=ability_id,
                source_ids=source_ids,
                status=skill_status,
            )
            if compact(ability.get('description')) and compact(ability.get('description')) == compact(comparison_fields.get('description')):
                builder._lineage_links[('relation', ability_relation_id, 'ability.description')] = (
                    'entity', skill_entity_id, 'skill.comparison.description')
            for key, value in comparison_fields.items():
                match = re.fullmatch(r'(?:ability:([^:]+):)?value\.(Cool\d+)', key)
                if match and (match[1] or skill_id) == ability_id and compact(value) == compact((ability.get('raw_values') or {}).get(match[2])):
                    builder._lineage_links[('entity', skill_entity_id, f'skill.comparison.{key}')] = (
                        'relation', ability_relation_id, f'ability.raw.{match[2]}')
            for field, lineage in (skill.get("field_lineage") or {}).items():
                if lineage.get("abilityId") == ability_id and lineage.get("proof") == "bound_engine_level_values_renderer":
                    parents = [("relation", ability_relation_id, f"ability.raw.{engine_field}") for engine_field in lineage.get("engineFields", [])]
                    for prefix in ("actual", "comparison"):
                        builder._aggregate_links[("entity", skill_entity_id, f"skill.{prefix}.{field}")] = parents
            for level in skill.get("player_levels") or []:
                binding = level.get("source_binding") or {}
                if binding.get("abilityId") != ability_id or not isinstance(binding.get("level"), int):
                    continue
                level_key = compact(level.get("key"))
                if not level_key:
                    continue
                level_subject = f"skill-level:{tower_id}:{safe_identity(skill_id)}:{safe_identity(level_key)}"
                engine_field = f"Cool{binding['level']}"
                raw_value = (ability.get("raw_values") or {}).get(engine_field)
                if raw_value is not None and compact(level.get("cooldown")) == compact(raw_value) + "秒":
                    builder._lineage_links[("entity", level_subject, "level.cooldown")] = ("relation", ability_relation_id, f"ability.raw.{engine_field}")
            ability_actual = dict(ability.get("actual_data") or {})
            authoritative_actual = skill.get("actual_data") or {}
            for field_key in list(ability_actual):
                if field_key not in authoritative_actual:
                    continue
                builder.add_fact(
                    subject_kind="relation",
                    subject_id=ability_relation_id,
                    field_path=f"ability.actual.{field_key}",
                    value=ability_actual.pop(field_key),
                    source_ids=[artifact_source_id],
                    comparable=False,
                    classification="technical",
                    policy="hidden",
                )
            builder.add_flat_facts(
                subject_kind="relation",
                subject_id=ability_relation_id,
                prefix="ability.actual",
                value=ability_actual,
                source_ids=[artifact_source_id],
            )
            builder.add_flat_facts(
                subject_kind="relation",
                subject_id=ability_relation_id,
                prefix="ability.raw",
                value=ability.get("raw_values") or {},
                source_ids=[artifact_source_id],
            )
            builder.add_fact(
                subject_kind="relation",
                subject_id=ability_relation_id,
                field_path="ability.description",
                value=ability.get("description"),
                source_ids=[artifact_source_id],
            )


def load_tower_modules(builder: GraphBuilder, artifact_root: Path, expected_sha256: str) -> None:
    database_root = artifact_root / "tower_database"
    index_path = database_root / "index.json"
    index = read_json(index_path)
    if compact(index.get("map_sha256")) != expected_sha256:
        raise ValueError("Tower database map hash mismatch")
    for category, key in (
        ("hero", "hero_towers"),
        ("growth", "growth_towers"),
        ("classified", "classified_towers"),
    ):
        entries = index.get(key) or []
        if not isinstance(entries, list):
            raise ValueError(f"Tower index category is invalid: {key}")
        for entry in entries:
            if not isinstance(entry, dict):
                raise ValueError(f"Tower index entry is invalid: {key}")
            relative = Path(compact(entry.get("path")))
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError(f"Unsafe tower module path: {relative}")
            module_path = database_root / relative
            if not module_path.is_file():
                raise ValueError(f"Tower module is missing: {module_path}")
            if compact(entry.get("sha256")) != file_sha256(module_path):
                raise ValueError(f"Tower module hash mismatch: {module_path}")
            module = read_json(module_path)
            if (
                compact(module.get("map_sha256")) != expected_sha256
                or compact(module.get("category")) != category
            ):
                raise ValueError(f"Tower module identity mismatch: {module_path}")
            relative_path = f"tower_database/{relative.as_posix()}"
            artifact_source_id = builder.add_source_artifact(
                path=module_path,
                relative_path=relative_path,
                kind="tower_module",
            )
            add_tower_module(builder, module, category, artifact_source_id)

    entries = index.get("system_rules") or []
    if not isinstance(entries, list):
        raise ValueError("Tower index system_rules is invalid")
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Tower index system rule entry is invalid")
        relative = Path(compact(entry.get("path")))
        if relative.is_absolute() or ".." in relative.parts:
            raise ValueError(f"Unsafe system rule path: {relative}")
        rule_path = database_root / relative
        if not rule_path.is_file():
            raise ValueError(f"System rule is missing: {rule_path}")
        if compact(entry.get("sha256")) != file_sha256(rule_path):
            raise ValueError(f"System rule hash mismatch: {rule_path}")
        rule = read_json(rule_path)
        if compact(rule.get("map_sha256")) != expected_sha256:
            raise ValueError(f"System rule map hash mismatch: {rule_path}")
        rule_id = compact(rule.get("rule_id"))
        if not rule_id:
            raise ValueError(f"System rule identity is missing: {rule_path}")
        source_id = builder.add_source_artifact(
            path=rule_path,
            relative_path=f"tower_database/{relative.as_posix()}",
            kind="system_rule",
        )
        entity_id = f"system-rule:{safe_identity(rule_id)}"
        builder.add_entity(
            entity_id,
            kind="system_rule",
            native_id=rule_id,
            name=rule.get("name") or rule_id,
            roles=["tower:hero", "system_rule"],
            source_ids=[source_id],
        )
        builder.add_fact(
            subject_kind="entity",
            subject_id=entity_id,
            field_path="rule.triggerAbilityId",
            value=rule.get("trigger_ability_id"),
            source_ids=[source_id],
            comparable=False,
            classification="technical",
            policy="hidden",
        )
        for member in rule.get("members") or []:
            if not isinstance(member, dict):
                continue
            ability_id = compact(member.get("ability_id"))
            if not ability_id:
                continue
            member_entity_id = f"ability:{safe_identity(ability_id)}"
            builder.add_entity(
                member_entity_id,
                kind="ability",
                native_id=ability_id,
                name=member.get("name") or ability_id,
                roles=["fixed_hero_option"],
                source_ids=[source_id],
            )
            builder.add_relation(
                relation_type="rule_has_member",
                from_entity_id=entity_id,
                to_entity_id=member_entity_id,
                qualifier=ability_id,
                source_ids=[source_id],
            )


def add_attack_forms(
    builder: GraphBuilder,
    unit_entity_id: str,
    unit_id: str,
    attack_forms: Any,
    source_ids: list[str],
) -> None:
    for index, attack in enumerate(attack_forms or []):
        if not isinstance(attack, dict):
            continue
        slot = compact(attack.get("slot")) or str(index + 1)
        weapon_entity_id = f"weapon:{unit_id}:{safe_identity(slot)}"
        review_reasons = [compact(attack.get("notes"))] if attack.get("needsManualReview") else []
        attack_status = review_status(bool(attack.get("needsManualReview")), review_reasons)
        builder.add_entity(
            weapon_entity_id,
            kind="weapon",
            native_id=f"{unit_id}:{slot}",
            name=attack.get("label") or f"weapon {slot}",
            roles=["unit_weapon"],
            source_ids=source_ids,
            status=attack_status,
        )
        builder.add_relation(
            relation_type="unit_has_weapon",
            from_entity_id=unit_entity_id,
            to_entity_id=weapon_entity_id,
            qualifier=slot,
            source_ids=source_ids,
            status=attack_status,
        )
        builder.add_flat_facts(
            subject_kind="entity",
            subject_id=weapon_entity_id,
            prefix="weapon",
            value=attack,
            source_ids=source_ids,
        )


def add_retained_abilities(
    builder: GraphBuilder,
    unit_entity_id: str,
    abilities: Any,
    source_ids: list[str],
    context: str = "wave",
) -> None:
    for ability in abilities or []:
        if not isinstance(ability, dict):
            continue
        ability_id = compact(ability.get("abilityId"))
        if not ability_id:
            continue
        ability_source_ids = list(source_ids)
        if compact(ability.get("sourceFile")):
            ability_source_ids.append(
                builder.add_source(
                    source_type="monster_ability",
                    source_file=compact(ability.get("sourceFile")),
                )
            )
        ability_entity_id = f"ability:{ability_id}"
        review_reasons = [compact(ability.get("tooltipNote"))] if ability.get("needsManualReview") else []
        ability_status = review_status(bool(ability.get("needsManualReview")), review_reasons)
        builder.add_entity(
            ability_entity_id,
            kind="ability",
            native_id=ability_id,
            name=ability.get("name"),
            roles=["retained_monster_ability"],
            source_ids=ability_source_ids,
            status=ability_status,
        )
        ability_relation_id = builder.add_relation(
            relation_type="unit_retains_ability",
            from_entity_id=unit_entity_id,
            to_entity_id=ability_entity_id,
            qualifier=f"{ability_id}@{context}",
            source_ids=ability_source_ids,
            status=ability_status,
        )
        builder.add_flat_facts(
            subject_kind="relation",
            subject_id=ability_relation_id,
            prefix="ability.monster",
            value={key: value for key, value in ability.items() if key != "sourceFile"},
            source_ids=source_ids,
        )


def add_conditional_capture_abilities(
    builder: GraphBuilder,
    role_entity_id: str,
    rule: Any,
    source_ids: list[str],
) -> None:
    if not isinstance(rule, dict):
        return
    for item in rule.get("conditionalBonusSkills") or []:
        if not isinstance(item, dict):
            continue
        unit_id = compact(item.get("targetUnitId"))
        ability_id = compact(item.get("abilityId"))
        if not unit_id or not ability_id:
            continue
        item_source_ids = list(source_ids)
        if compact(item.get("sourceFile")):
            item_source_ids.append(
                builder.add_source(
                    source_type="script_capture_bonus_skill",
                    source_file=compact(item.get("sourceFile")),
                    source_line=item.get("sourceLine"),
                )
            )
        unit_entity_id = f"unit:{unit_id}"
        ability_entity_id = f"ability:{ability_id}"
        item_status = review_status(bool(item.get("needsManualReview")))
        builder.add_entity(
            unit_entity_id,
            kind="unit",
            native_id=unit_id,
            name=item.get("targetName"),
            roles=["monster"],
            source_ids=item_source_ids,
            status=item_status,
        )
        builder.add_entity(
            ability_entity_id,
            kind="ability",
            native_id=ability_id,
            name=item.get("abilityName"),
            roles=["conditional_capture_ability"],
            source_ids=item_source_ids,
            status=item_status,
        )
        relation_id = builder.add_relation(
            relation_type="unit_gains_capture_ability",
            from_entity_id=unit_entity_id,
            to_entity_id=ability_entity_id,
            qualifier=role_entity_id.removeprefix("summon-role:"),
            source_ids=item_source_ids,
            status=item_status,
        )
        builder.add_flat_facts(
            subject_kind="relation",
            subject_id=relation_id,
            prefix="captureBonus",
            value={
                "role": item.get("role"),
                "chance": item.get("chance"),
                "effectText": item.get("effectText"),
                "mayDuplicateRandomSkill": item.get("mayDuplicateRandomSkill"),
                "distinctSkillChanceText": item.get("distinctSkillChanceText"),
            },
            source_ids=item_source_ids,
        )


def add_attack_variants(
    builder: GraphBuilder,
    unit_entity_id: str,
    unit_id: str,
    variants: Any,
    source_ids: list[str],
) -> None:
    label_counts: Counter[str] = Counter()
    for index, variant in enumerate(variants or []):
        if not isinstance(variant, dict):
            continue
        label = compact(variant.get("label")) or f"variant-{index + 1}"
        label_counts[label] += 1
        variant_id = (
            f"attack-variant:{unit_id}:{safe_identity(label)}:{label_counts[label]}"
        )
        builder.add_entity(
            variant_id,
            kind="attack_variant",
            native_id=f"{unit_id}:{label}:{label_counts[label]}",
            name=label,
            roles=["pet_attack_variant"],
            source_ids=source_ids,
        )
        builder.add_relation(
            relation_type="unit_has_attack_variant",
            from_entity_id=unit_entity_id,
            to_entity_id=variant_id,
            qualifier=f"{label}:{label_counts[label]}",
            source_ids=source_ids,
        )
        builder.add_flat_facts(
            subject_kind="entity",
            subject_id=variant_id,
            prefix="variant",
            value={key: value for key, value in variant.items() if key != "attackForms"},
            source_ids=source_ids,
        )
        for attack in variant.get("attackForms") or []:
            if not isinstance(attack, dict):
                continue
            slot = compact(attack.get("slot"))
            if not slot:
                continue
            weapon_entity_id = f"weapon:{unit_id}:{safe_identity(slot)}"
            builder.add_entity(
                weapon_entity_id,
                kind="weapon",
                native_id=f"{unit_id}:{slot}",
                name=attack.get("label") or f"weapon {slot}",
                roles=["unit_weapon"],
                source_ids=source_ids,
            )
            relation_id = builder.add_relation(
                relation_type="variant_enables_weapon",
                from_entity_id=variant_id,
                to_entity_id=weapon_entity_id,
                qualifier=slot,
                source_ids=source_ids,
            )
            builder.add_flat_facts(
                subject_kind="relation",
                subject_id=relation_id,
                prefix="enabledWeapon",
                value=attack,
                source_ids=source_ids,
            )


def add_monster_record(
    builder: GraphBuilder,
    record: dict[str, Any],
    source_ids: list[str],
    *,
    wave_entity_id: str = "",
    role_entity_id: str = "",
) -> None:
    unit_id = compact(record.get("monsterId") or record.get("unitId"))
    if not unit_id:
        builder.issues.append("Monster record without stable unit id")
        return
    unit_entity_id = f"unit:{unit_id}"
    roles = ["monster"]
    if role_entity_id:
        roles.append(f"summon:{role_entity_id.removeprefix('summon-role:')}")
    review_reasons = [compact(record.get("notes"))] if record.get("needsManualReview") else []
    record_status = review_status(bool(record.get("needsManualReview")), review_reasons)
    builder.add_entity(
        unit_entity_id,
        kind="unit",
        native_id=unit_id,
        name=record.get("name"),
        roles=roles,
        source_ids=source_ids,
        status=record_status,
    )
    excluded = {
        "monsterId",
        "unitId",
        "name",
        "attackForms",
        "petAttackVariants",
        "retainedAbilities",
        "appearance",
        "appearanceChance",
        "sourceLine",
        "appearsInWaves",
        "role",
        "skillCastTiming",
    }
    builder.add_flat_facts(
        subject_kind="entity",
        subject_id=unit_entity_id,
        prefix="monster",
        value={key: value for key, value in record.items() if key not in excluded},
        source_ids=source_ids,
    )
    add_attack_forms(builder, unit_entity_id, unit_id, record.get("attackForms"), source_ids)
    add_attack_variants(builder, unit_entity_id, unit_id, record.get("petAttackVariants"), source_ids)
    add_retained_abilities(
        builder, unit_entity_id, record.get("retainedAbilities"), source_ids,
        context=role_entity_id.removeprefix("summon-role:") if role_entity_id else "wave",
    )

    if wave_entity_id:
        relation_id = builder.add_relation(
            relation_type="wave_contains_monster",
            from_entity_id=wave_entity_id,
            to_entity_id=unit_entity_id,
            qualifier=compact(record.get("appearance")),
            source_ids=source_ids,
            status=record_status,
        )
        builder.add_flat_facts(
            subject_kind="relation",
            subject_id=relation_id,
            prefix="appearance",
            value={
                "mode": record.get("appearance"),
                "chance": record.get("appearanceChance"),
            },
            source_ids=source_ids,
        )
    if role_entity_id:
        relation_id = builder.add_relation(
            relation_type="summon_role_includes_unit",
            from_entity_id=role_entity_id,
            to_entity_id=unit_entity_id,
            source_ids=source_ids,
            status=record_status,
        )
        builder.add_flat_facts(
            subject_kind="relation",
            subject_id=relation_id,
            prefix="summonContext",
            value={
                "appearsInWaves": record.get("appearsInWaves"),
                "skillCastTiming": record.get("skillCastTiming"),
            },
            source_ids=source_ids,
        )


def load_monsters(builder: GraphBuilder, artifact_root: Path, expected_sha256: str) -> None:
    path = artifact_root / "monsters" / "monster_repository.json"
    repository = read_json(path)
    if compact(repository.get("mapSha256")) != expected_sha256:
        raise ValueError("Monster repository map hash mismatch")
    artifact_source_id = builder.add_source_artifact(
        path=path,
        relative_path="monsters/monster_repository.json",
        kind="monster_repository",
    )
    source_ids = [artifact_source_id]
    root_entity_id = "repository:monsters"
    builder.add_entity(
        root_entity_id,
        kind="repository",
        native_id="monsters",
        name="monster repository",
        roles=["monster_repository"],
        source_ids=source_ids,
    )
    capture_rules = repository.get("captureRules") or {}
    # Missing extraction is unresolved, including an empty list from a failed
    # extractor. A proved read-empty list remains a different observation.
    capture_fields = ("randomSkillPool", "additionalRandomSkillRolls", "randomTalents", "attackChoicePairs")
    for role in ("beastmaster", "fumo"):
        rule = capture_rules.get(role) if isinstance(capture_rules, dict) else None
        rule = rule if isinstance(rule, dict) else {}
        coverage = rule.get("extractionCoverage") or {}
        for key in sorted(set(rule) | set(capture_fields)):
            if key in {"conditionalBonusSkills", "extractionCoverage", "randomDeclarations", "unreadRandomSourceLines", "actionBinding"}:
                continue
            evidence = coverage.get(key) or {}
            unread = key in capture_fields and evidence.get("status") != "read"
            builder.add_flat_facts(
                subject_kind="entity", subject_id=root_entity_id,
                prefix=f"captureRules.{role}.{key}", value=rule.get(key),
                source_ids=source_ids, status="unresolved" if unread else None,
                review_reasons=[evidence.get("reason") or "捕捉规则字段未取得完整读取证明"] if unread else [],
            )
    builder.add_flat_facts(
        subject_kind="entity",
        subject_id=root_entity_id,
        prefix="audit",
        value=repository.get("audit") or {},
        source_ids=source_ids,
        comparable=False,
    )

    for wave_index, wave in enumerate(repository.get("waves") or []):
        if not isinstance(wave, dict):
            continue
        number = compact(wave.get("waveNumber")) or str(wave_index + 1)
        scenario = compact(wave.get("scenario")) or "default"
        wave_entity_id = f"wave:{safe_identity(number)}:{safe_identity(scenario)}"
        wave_source_ids = list(source_ids)
        if wave.get("sourceLine"):
            wave_source_ids.append(
                builder.add_source(
                    source_type="script_wave",
                    source_file="war3map.j",
                    source_line=wave.get("sourceLine"),
                )
            )
        builder.add_entity(
            wave_entity_id,
            kind="wave",
            native_id=f"{number}:{scenario}",
            name=wave.get("label") or f"wave {number}",
            roles=["monster_wave"],
            source_ids=wave_source_ids,
        )
        builder.add_flat_facts(
            subject_kind="entity",
            subject_id=wave_entity_id,
            prefix="wave",
            value={
                key: value
                for key, value in wave.items()
                if key not in {"candidates", "sourceLine"}
            },
            source_ids=wave_source_ids,
        )
        for candidate in wave.get("candidates") or []:
            if not isinstance(candidate, dict):
                continue
            candidate_source_ids = list(wave_source_ids)
            if candidate.get("sourceLine"):
                candidate_source_ids.append(
                    builder.add_source(
                        source_type="script_spawn",
                        source_file="war3map.j",
                        source_line=candidate.get("sourceLine"),
                    )
                )
            add_monster_record(
                builder,
                candidate,
                candidate_source_ids,
                wave_entity_id=wave_entity_id,
            )

    for role_key, role_name in (("beastmasterPets", "beastmaster"), ("fumoPets", "fumo")):
        role_entity_id = f"summon-role:{role_name}"
        builder.add_entity(
            role_entity_id,
            kind="summon_role",
            native_id=role_name,
            name=role_name,
            roles=["summon_role"],
            source_ids=source_ids,
        )
        add_conditional_capture_abilities(
            builder,
            role_entity_id,
            capture_rules.get(role_name) if isinstance(capture_rules, dict) else None,
            source_ids,
        )
        for record in repository.get(role_key) or []:
            if isinstance(record, dict):
                add_monster_record(
                    builder,
                    record,
                    source_ids,
                    role_entity_id=role_entity_id,
                )


def load_pets(builder: GraphBuilder, artifact_root: Path, expected_sha256: str) -> None:
    path = artifact_root / "pets" / "pet_repository.json"
    repository = read_json(path)
    if compact(repository.get("mapSha256")) != expected_sha256:
        raise ValueError("Pet repository map hash mismatch")
    artifact_source_id = builder.add_source_artifact(
        path=path,
        relative_path="pets/pet_repository.json",
        kind="pet_repository",
    )
    source_ids = [artifact_source_id]
    root_entity_id = "repository:pets"
    builder.add_entity(
        root_entity_id,
        kind="repository",
        native_id="pets",
        name="pet repository",
        roles=["pet_repository"],
        source_ids=source_ids,
    )
    builder.add_flat_facts(
        subject_kind="entity",
        subject_id=root_entity_id,
        prefix="commonRules",
        value=repository.get("commonRules") or {},
        source_ids=source_ids,
    )
    builder.add_flat_facts(
        subject_kind="entity",
        subject_id=root_entity_id,
        prefix="audit",
        value=repository.get("audit") or {},
        source_ids=source_ids,
        comparable=False,
    )

    for pet_index, pet in enumerate(repository.get("pets") or []):
        if not isinstance(pet, dict):
            continue
        unit_id = compact(pet.get("unitId")) or f"index-{pet_index}"
        pet_entity_id = f"unit:{unit_id}"
        pet_source_ids = list(source_ids)
        review_reasons = ["宠物记录标记为需要人工核对"] if pet.get("needsManualReview") else []
        pet_status = review_status(bool(pet.get("needsManualReview")), review_reasons)
        builder.add_entity(
            pet_entity_id,
            kind="unit",
            native_id=unit_id,
            name=pet.get("name"),
            roles=["pet"],
            source_ids=pet_source_ids,
            status=pet_status,
        )
        excluded = {"unitId", "name", "abilityId", "candyLevels", "towerAssociations", "sourceEvidence", "skillBranches"}
        builder.add_flat_facts(
            subject_kind="entity",
            subject_id=pet_entity_id,
            prefix="pet",
            value={key: value for key, value in pet.items() if key not in excluded},
            source_ids=pet_source_ids,
        )
        for branch in pet.get("skillBranches") or []:
            branch_id = compact(branch.get("abilityId"))
            if not branch_id:
                continue
            branch_sources = list(pet_source_ids)
            for evidence in branch.get("sourceEvidence") or []:
                branch_sources.append(builder.add_source(
                    source_type="pet_branch_evidence", source_file=evidence.get("sourceFile", ""),
                    source_line=evidence.get("sourceLine", ""), evidence_id=evidence.get("objectId") or branch_id,
                ))
            branch_status = review_status(bool(branch.get("needsManualReview")), ["随机宠物分支存在未确认说明或脚本行为"] if branch.get("needsManualReview") else [])
            builder.add_entity(f"ability:{branch_id}", kind="ability", native_id=branch_id, name=branch.get("skillName"), roles=["pet_ability"], source_ids=branch_sources, status=branch_status)
            builder.add_relation(relation_type="pet_has_ability", from_entity_id=pet_entity_id, to_entity_id=f"ability:{branch_id}", qualifier=branch_id, source_ids=branch_sources, status=branch_status)
            builder.add_flat_facts(
                subject_kind="entity", subject_id=pet_entity_id, prefix=f"pet.branch:{branch_id}",
                value={key: value for key, value in branch.items() if key not in {"sourceEvidence", "objectData", "abilityId"}},
                source_ids=branch_sources, status=branch_status,
            )
        ability_id = compact(pet.get("abilityId"))
        if ability_id:
            ability_entity_id = f"ability:{ability_id}"
            builder.add_entity(
                ability_entity_id,
                kind="ability",
                native_id=ability_id,
                name=pet.get("skillName"),
                roles=["pet_ability"],
                source_ids=pet_source_ids,
                status=pet_status,
            )
            builder.add_relation(
                relation_type="pet_has_ability",
                from_entity_id=pet_entity_id,
                to_entity_id=ability_entity_id,
                qualifier=ability_id,
                source_ids=pet_source_ids,
                status=pet_status,
            )

        level_counts: Counter[str] = Counter()
        for level_index, level in enumerate(pet.get("candyLevels") or []):
            if not isinstance(level, dict):
                continue
            label = compact(level.get("level")) or f"index-{level_index}"
            level_counts[label] += 1
            level_entity_id = (
                f"pet-level:{unit_id}:{safe_identity(label)}:{level_counts[label]}"
            )
            builder.add_entity(
                level_entity_id,
                kind="pet_level",
                native_id=f"{unit_id}:{label}:{level_counts[label]}",
                name=label,
                roles=["candy_level"],
                source_ids=pet_source_ids,
                status=pet_status,
            )
            builder.add_relation(
                relation_type="pet_has_candy_level",
                from_entity_id=pet_entity_id,
                to_entity_id=level_entity_id,
                qualifier=f"{label}:{level_counts[label]}",
                source_ids=pet_source_ids,
                status=pet_status,
            )
            builder.add_flat_facts(
                subject_kind="entity",
                subject_id=level_entity_id,
                prefix="candy",
                value=level,
                source_ids=pet_source_ids,
            )

        association_counts: Counter[str] = Counter()
        for association in pet.get("towerAssociations") or []:
            if not isinstance(association, dict):
                continue
            tower_name = compact(association.get("towerName")) or "unknown"
            tower_category = compact(association.get("towerCategory")) or "unknown"
            association_key = f"{tower_category}:{tower_name}"
            association_counts[association_key] += 1
            target_id = f"tower-reference:{safe_identity(tower_category)}:{safe_identity(tower_name)}"
            association_source_ids = list(pet_source_ids)
            if compact(association.get("sourceFile")):
                association_source_ids.append(
                    builder.add_source(
                        source_type="pet_tower_association",
                        source_file=association.get("sourceFile"),
                        evidence_id=association.get("sourceItemId"),
                    )
                )
            association_reasons = (
                ["宠物与塔的关联标记为需要人工核对"]
                if association.get("needsManualReview")
                else []
            )
            association_status = (
                review_status(True, association_reasons)
                if association.get("needsManualReview")
                else "inferred"
            )
            builder.add_entity(
                target_id,
                kind="tower_reference",
                native_id=association_key,
                name=tower_name,
                roles=["tower_reference", f"tower:{tower_category}"],
                source_ids=association_source_ids,
                status=association_status,
            )
            relation_id = builder.add_relation(
                relation_type="pet_affects_tower",
                from_entity_id=pet_entity_id,
                to_entity_id=target_id,
                qualifier=f"{association_key}:{association_counts[association_key]}",
                source_ids=association_source_ids,
                status=association_status,
            )
            builder.add_flat_facts(
                subject_kind="relation",
                subject_id=relation_id,
                prefix="association",
                value={
                    key: value
                    for key, value in association.items()
                    if key not in {"towerName", "towerCategory", "sourceFile"}
                },
                source_ids=association_source_ids,
                status=association_status,
            )


def validate_document(document: dict[str, Any], expected_sha256: str | None = None) -> None:
    if document.get("schemaVersion") != SCHEMA_VERSION:
        raise ValueError("Common fact layer schema version is invalid")
    if expected_sha256 and compact(document.get("mapSha256")) != expected_sha256:
        raise ValueError("Common fact layer map hash mismatch")
    if document.get("generatedFrom") != "normalized_runtime_artifacts":
        raise ValueError("Common fact layer source mode is invalid")

    def unique_ids(items: Any, label: str) -> set[str]:
        if not isinstance(items, list):
            raise ValueError(f"Common fact layer {label} must be a list")
        ids = [compact(item.get("id")) for item in items if isinstance(item, dict)]
        if len(ids) != len(items) or any(not item for item in ids) or len(ids) != len(set(ids)):
            raise ValueError(f"Common fact layer {label} contains invalid or duplicate ids")
        return set(ids)

    entity_ids = unique_ids(document.get("entities"), "entities")
    relation_ids = unique_ids(document.get("relations"), "relations")
    fact_ids = unique_ids(document.get("facts"), "facts")
    source_ids = unique_ids(document.get("sources"), "sources")
    artifact_ids = unique_ids(document.get("sourceArtifacts"), "source artifacts")
    if not fact_ids or not artifact_ids:
        raise ValueError("Common fact layer cannot be empty")

    for relation in document["relations"]:
        if relation.get("fromEntityId") not in entity_ids or relation.get("toEntityId") not in entity_ids:
            raise ValueError("Common fact layer relation has a dangling entity reference")
        if any(source_id not in source_ids for source_id in relation.get("sourceIds") or []):
            raise ValueError("Common fact layer relation has a dangling source reference")
    for fact in document["facts"]:
        subject_ids = entity_ids if fact.get("subjectKind") == "entity" else relation_ids
        if fact.get("subjectId") not in subject_ids:
            raise ValueError("Common fact layer fact has a dangling subject reference")
        if fact.get("status") not in FACT_STATUSES:
            raise ValueError("Common fact layer fact has an invalid status")
        if any(source_id not in source_ids for source_id in fact.get("sourceIds") or []):
            raise ValueError("Common fact layer fact has a dangling source reference")
    coverage = document.get("coverage") or {}
    if coverage.get("sourceArtifactCount") != len(artifact_ids):
        raise ValueError("Common fact layer source artifact coverage count is invalid")
    if coverage.get("entityCount") != len(entity_ids):
        raise ValueError("Common fact layer entity coverage count is invalid")
    if coverage.get("relationCount") != len(relation_ids):
        raise ValueError("Common fact layer relation coverage count is invalid")
    if coverage.get("factCount") != len(fact_ids):
        raise ValueError("Common fact layer fact coverage count is invalid")
    raw_fact_ids = {
        fact.get("id")
        for fact in document["facts"]
        if str(fact.get("fieldPath") or "").startswith("artifact.raw/")
    }
    if coverage.get("semanticCoverageStatus") == SEMANTIC_COVERAGE_STATUS:
        if coverage.get("rawCoverageArtifactCount") != len(artifact_ids):
            raise ValueError("Common fact layer raw artifact coverage count is invalid")
        if coverage.get("rawCoverageFactCount") != len(raw_fact_ids):
            raise ValueError("Common fact layer raw fact coverage count is invalid")
        for artifact in document["sourceArtifacts"]:
            if not isinstance(artifact.get("rawFactCount"), int) or artifact["rawFactCount"] <= 0:
                raise ValueError("Common fact layer source artifact lacks raw fact coverage")


def build_common_fact_layer(
    artifact_root: Path,
    expected_sha256: str | None = None,
    output_dir: Path | None = None,
) -> dict[str, Any]:
    artifact_root = Path(artifact_root)
    tower_index = read_json(artifact_root / "tower_database" / "index.json")
    map_sha256 = expected_sha256 or compact(tower_index.get("map_sha256"))
    if not map_sha256:
        raise ValueError("Cannot determine map SHA-256 for common fact layer")
    builder = GraphBuilder(map_sha256)
    load_tower_modules(builder, artifact_root, map_sha256)
    load_monsters(builder, artifact_root, map_sha256)
    load_pets(builder, artifact_root, map_sha256)
    document = builder.document()
    try:
        from script_semantics import attach_semantic_proofs
    except ModuleNotFoundError as exc:
        if exc.name != 'script_semantics':
            raise
        from tools.script_semantics import attach_semantic_proofs
    attach_semantic_proofs(document)
    validate_document(document, map_sha256)

    output_dir = output_dir or artifact_root / "common_facts"
    graph_path = output_dir / "common_fact_layer.json.gz"
    graph_sha256, archive_sha256 = write_gzip_json(graph_path, document)
    coverage = document["coverage"]
    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "identityVersion": IDENTITY_VERSION,
        "builderVersion": BUILDER_VERSION,
        "interpretationVersion": "phase1-1",
        "mapSha256": map_sha256,
        "graphFile": graph_path.name,
        "graphEncoding": "gzip+json",
        "graphSha256": graph_sha256,
        "archiveSha256": archive_sha256,
        "sourceCoverageComplete": bool(coverage.get("sourceCoverageComplete")),
        "semanticCoverageStatus": coverage.get("semanticCoverageStatus"),
        "counts": {
            "sourceArtifacts": coverage.get("sourceArtifactCount", 0),
            "entities": coverage.get("entityCount", 0),
            "relations": coverage.get("relationCount", 0),
            "facts": coverage.get("factCount", 0),
            "comparableFacts": coverage.get("comparableFactCount", 0),
            "rawCoverageFacts": coverage.get("rawCoverageFactCount", 0),
        },
        "factStatusCounts": coverage.get("factStatusCounts", {}),
        "issues": coverage.get("issues", []),
    }
    write_json(output_dir / "manifest.json", manifest)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "builderVersion": BUILDER_VERSION,
        "mapSha256": map_sha256,
        "graphSha256": graph_sha256,
        "archiveSha256": archive_sha256,
        "coverageComplete": manifest["sourceCoverageComplete"],
        "semanticCoverageStatus": manifest["semanticCoverageStatus"],
        **manifest["counts"],
        "factStatusCounts": manifest["factStatusCounts"],
        "issues": manifest["issues"],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-root", type=Path, required=True)
    parser.add_argument("--expected-sha256", default="")
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args(argv)
    report = build_common_fact_layer(
        args.artifact_root,
        expected_sha256=args.expected_sha256 or None,
        output_dir=args.output_dir,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
