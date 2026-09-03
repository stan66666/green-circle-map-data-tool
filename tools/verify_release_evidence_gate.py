from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON 根节点必须是对象：{path}")
    return value


def normalized(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: normalized(value[key]) for key in sorted(value)}
    if isinstance(value, list):
        items = [normalized(item) for item in value]
        return sorted(items, key=lambda item: json.dumps(item, ensure_ascii=False, sort_keys=True))
    return value


def selected(item: dict[str, Any], fields: list[str]) -> dict[str, Any]:
    return normalized({field: item.get(field) for field in fields})


def signature(item: dict[str, Any]) -> str:
    return json.dumps(normalized(item), ensure_ascii=False, sort_keys=True)


def anomaly_identity(item: dict[str, Any]) -> dict[str, Any]:
    kind = item.get("kind")
    fields_by_kind = {
        "incomplete_attack_form": [
            "kind", "monsterId", "slot", "missingFields", "sourceStatus"
        ],
        "random_skill_damage_type_gap": [
            "kind", "abilityId", "roles", "sourceStatus"
        ],
        "version_needs_review": ["kind", "value"],
    }
    fields = fields_by_kind.get(str(kind))
    if fields is None:
        return normalized(item)
    return selected(item, fields)


def versions_for_group(baseline: dict[str, Any], group_name: str) -> set[str]:
    groups = baseline.get("versionGroups")
    if not isinstance(groups, dict) or group_name not in groups:
        raise ValueError(f"证据基线引用了不存在的版本组：{group_name}")
    values = groups[group_name]
    if not isinstance(values, list) or any(not isinstance(item, str) for item in values):
        raise ValueError(f"版本组格式无效：{group_name}")
    return set(values)


def verify_report(report: dict[str, Any], baseline: dict[str, Any]) -> dict[str, Any]:
    failures: list[str] = []
    if baseline.get("schemaVersion") != 1:
        failures.append("证据基线 schemaVersion 必须为 1")
    if report.get("schemaVersion") != 1:
        failures.append("完整性报告 schemaVersion 必须为 1")

    summary = report.get("summary") or {}
    for field, expected in (baseline.get("requiredSummaryValues") or {}).items():
        actual = summary.get(field)
        if actual != expected:
            failures.append(f"汇总字段 {field} 不一致：期望 {expected!r}，实际 {actual!r}")

    versions = report.get("versions") or []
    actual_versions = {str(item.get("version")) for item in versions}
    expected_versions = versions_for_group(baseline, "all")
    if actual_versions != expected_versions:
        failures.append(
            "地图版本集合不一致：缺少 "
            f"{sorted(expected_versions - actual_versions)}；新增 {sorted(actual_versions - expected_versions)}"
        )

    anomaly_rules = baseline.get("allowedAnomalies") or []
    detail_rules = baseline.get("exactMonsterDetailSets") or []
    for version in versions:
        version_name = str(version.get("version"))
        actual_anomalies = [
            anomaly_identity(item)
            for item in (version.get("anomalies") or [])
            if isinstance(item, dict)
        ]
        expected_anomalies = [
            normalized(rule["match"])
            for rule in anomaly_rules
            if version_name in versions_for_group(baseline, str(rule["versionGroup"]))
        ]
        actual_signatures = sorted(signature(item) for item in actual_anomalies)
        expected_signatures = sorted(signature(item) for item in expected_anomalies)
        if actual_signatures != expected_signatures:
            failures.append(
                f"{version_name} 审计异常清单变化：期望 {expected_anomalies!r}，实际 {actual_anomalies!r}"
            )

        monster_details = ((version.get("monsters") or {}).get("details") or {})
        paths_for_version: dict[str, int] = {}
        for rule in detail_rules:
            if version_name not in versions_for_group(baseline, str(rule["versionGroup"])):
                continue
            path = str(rule["path"])
            paths_for_version[path] = paths_for_version.get(path, 0) + 1
            fields = [str(field) for field in rule["identityFields"]]
            actual_rows = [
                selected(item, fields)
                for item in (monster_details.get(path) or [])
                if isinstance(item, dict)
            ]
            expected_rows = [selected(item, fields) for item in rule["expected"]]
            if sorted(signature(item) for item in actual_rows) != sorted(
                signature(item) for item in expected_rows
            ):
                failures.append(
                    f"{version_name} 怪物证据集合 {path} 变化："
                    f"期望 {expected_rows!r}，实际 {actual_rows!r}"
                )
        duplicate_paths = sorted(path for path, count in paths_for_version.items() if count != 1)
        if duplicate_paths:
            failures.append(f"{version_name} 证据基线路径匹配次数异常：{duplicate_paths}")

        if any(item.get("severity") == "FAIL" for item in version.get("anomalies") or []):
            failures.append(f"{version_name} 含 FAIL 级数据异常")

    return {
        "passed": not failures,
        "versionCount": len(versions),
        "acceptedReviewCount": sum(len(item.get("anomalies") or []) for item in versions),
        "failures": failures,
    }


def verify_version_audit(path: Path, baseline: dict[str, Any]) -> list[str]:
    report = read_json(path)
    summary = report.get("summary") or {}
    expected_version_count = len(versions_for_group(baseline, "all"))
    failures: list[str] = []
    if summary.get("failureCount") != 0:
        failures.append(f"全版本对比审计 FAIL={summary.get('failureCount')}")
    if summary.get("warningCount") != 0:
        failures.append(f"全版本对比审计 WARNING={summary.get('warningCount')}")
    if summary.get("mapVersionCount") != expected_version_count:
        failures.append(
            "全版本对比地图数量不一致："
            f"期望 {expected_version_count}，实际 {summary.get('mapVersionCount')}"
        )
    if report.get("strongBanditCheck", {}).get("passed") is not True:
        failures.append("强盗领主新增回归检查未通过")
    return failures


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="校验分享包数据证据与已批准基线完全一致")
    parser.add_argument(
        "--report",
        type=Path,
        default=ROOT / ".packaging" / "audits" / "project-data" / "project_data_completeness.json",
    )
    parser.add_argument(
        "--baseline",
        type=Path,
        default=ROOT / "config" / "release-evidence-baseline.json",
    )
    parser.add_argument(
        "--version-audit",
        type=Path,
        default=ROOT / "docs" / "audits" / "version-data-integrity.json",
    )
    parser.add_argument("--output", type=Path)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    baseline = read_json(args.baseline)
    result = verify_report(read_json(args.report), baseline)
    result["failures"].extend(verify_version_audit(args.version_audit, baseline))
    result["passed"] = not result["failures"]
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(
            json.dumps(result, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
