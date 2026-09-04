"""Independent artifact assertions for the staged mechanism closeout."""

import argparse
import gzip
import hashlib
import json
from collections import Counter
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def verify(stage: Path):
    report = read(stage / "reparse-report.json")
    if not report.get("finishedAt") or len(report["maps"]) != 17:
        raise ValueError("All seventeen maps must finish staging first")
    results = []
    for entry in report["maps"]:
        root = stage / entry["mapId"] / "artifacts"
        manifest = read(root / "manifest.json")
        if manifest["parserVersion"] != "43" or manifest["commonFactBuilderVersion"] != "6":
            raise ValueError("Unexpected parser or common builder")
        module_paths = sorted((root / "tower_database").glob("*/*.json"))
        modules = {value["tower"]["tower_id"]: value for path in module_paths if "tower" in (value := read(path))}

        def skill(tower, ability):
            return next(value for value in modules[tower]["skills"] if value["skill_id"] == ability)

        group = skill("h004", "A0A8")
        assert group["actual_data"]["damage"] == "额外伤害25点", entry["version"]
        assert group["source_decisions"][0]["sourceKind"] == "user_source_preference"
        assert any("%" in value for value in group["descriptions"])
        thunder = skill("n00W", "A06W")["actual_data"]["resource_cost"]
        if entry["version"] in {"V8.2.4", "V8.2.9", "V8.5.4"}:
            assert thunder == "一级 16点魔法；二级 32点魔法；三级 48点魔法；四级 96点魔法"
        elif entry["version"] in {"V8.8.1", "V8.8.2"}:
            assert thunder == "0点魔法（用户确认）"
        else:
            assert thunder == "未找到", "Historical boundary must not be guessed"
        lines = (root / "raw/war3map.j").read_text(encoding="utf-8-sig").splitlines()
        operations = []
        for module in modules.values():
            operations.extend(module["tower"].get("runtime_mechanisms", []))
            for record in module["skills"]:
                operations.extend(record.get("mechanism_contract", {}).get("mechanisms", []))
        roles = Counter()
        for record in operations:
            line = lines[record["source_line"] - 1]
            roles[record["role"]] += 1
            for operation in record["operations"]:
                if operation["kind"] in {"damage", "resource_cost"}:
                    assert operation["expression"] in line, (entry["version"], record["source_line"])
                if operation["kind"] == "damage":
                    assert "UnitDamage" in line
                    assert operation["attackType"] in line and operation["damageType"] in line
                if operation["kind"] == "resource_cost":
                    assert "SetPlayerState" in line and "GetPlayerState" in line
        common = read(root / "common_facts/manifest.json")
        archive = (root / "common_facts" / common["graphFile"]).read_bytes()
        assert hashlib.sha256(archive).hexdigest() == common["archiveSha256"]
        payload = gzip.decompress(archive)
        assert hashlib.sha256(payload).hexdigest() == common["graphSha256"]
        graph = json.loads(payload)
        for source in graph["sourceArtifacts"]:
            assert hashlib.sha256((root / source["path"]).read_bytes()).hexdigest() == source["sha256"]
        if entry["version"] in {"V8.8.1", "V8.8.2"}:
            phoenix = modules["h073"]["tower"]["runtime_mechanisms"]
            assert sum(record["role"] == "combat" for record in phoenix) == 18
            dog = skill("h086", "A0WN")["mechanism_contract"]["mechanisms"]
            assert any(record["role"] == "resource_cost" and "*18" in record["operations"][0]["expression"] for record in dog)
            for ability in ("A0WU", "A0WV", "A0X0"):
                assert skill("h073", ability)["actual_data"]["damage"] == "不适用（配置/升级按钮）"
        results.append({"version": entry["version"], "operations": len(operations), "roles": dict(roles), "thunderCost": thunder, "sourceHashesVerified": len(graph["sourceArtifacts"]), "passed": True})
        print(f"Mechanism assertions: {entry['version']} passed", flush=True)
    output = {"passed": True, "mapCount": len(results), "maps": results, "historicalThunderBoundaryPending": True}
    (stage / "mechanism-verification.json").write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return output


if __name__ == "__main__":
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--stage", type=Path, required=True)
    args = arguments.parse_args()
    verify(args.stage.resolve())
