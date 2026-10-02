"""Version-scoped user adjudications, separate from map-authored source data."""

REVIEWED_MAP_HASHES = frozenset({
    "4b4d4d9d22659b670e39656beb99ea7567e8ff492fd29a9aa51010db55bef109",
    "8e859f621677b1303d03574d64d87109a8741c787b659c03325d4e38579a9d3a",
    "fa5bebccae7dd0bb587bb6beb00129201c8cae023441263bfa00616f91c4a0d9",
    "55fb48ce7e373b435e776c779cd8747acd9164d93661bedf7fcbade35613a793",
    "4380fdcb2e03d48a7259fc59e293fb36b120c7f65471ebaa94445674a9d24a43",
    "1627da90fa78905ba7e034215e504b8c7b1738bf19f5267b9f29b1cbd366c03e",
    "619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996",
    "b78fe905a418b054fcad014d7ce01a2aab487cb293403f0d686b4c00ddffab09",
    "ccdf4cfb58c384fbe85097f1618adabd5181daac6e8ad50c70b36c4f6e9ea286",
    "40a9f1f9cf2d2b64260ae825425032763bcbd1fd75d0d16b296a29fff284bc05",
    "1d860d71751dd45d0d84b38c09368c963a7e7cf3c3dfb0d18f4242f7ac73e1c1",
    "107d803fae60a78c9510f824d3bdbc0159f34fd4f4481630056a51e8cf77130e",
    "60a2b40c90e0e2e4aa314f9b796802bbad90842302462ba0bf9ba23e872de5d8",
    "e9beb8394a000a68d256529416fc0bf44c6ed849ee949445a4ef7a6fadff240e",
    "ce8d92aea94584c31393f936c0b14b383ebc1db1a5934b9358dd9ea4f74b38f0",
    "395b05084d9abf70ecdf5acc3a5fe8fd6a4c2b97fb074efa28afb6326859541c",
})
LATEST_CONFIRMED_MAP = "395b05084d9abf70ecdf5acc3a5fe8fd6a4c2b97fb074efa28afb6326859541c"
GROUP_ATTACK_SCRIPT_FINGERPRINT = "1be84e26b9548989213cf6e26068e619b0847d05ae60f69a4c472da852fdabc3"
THUNDER_CLAP_SCRIPT_FINGERPRINT = "3dcd3f99fdffe54e99c6c1123e72ba86b2b8259b31d5b0df22340ffd5a394340"
REVIEWED_CONFIGURATION_SKILLS = {
    ("h00Z", "A08R"), ("h073", "A0WS"), ("h073", "A0WT"),
    ("h073", "A0WU"), ("h073", "A0WV"), ("h073", "A0WY"),
    ("h073", "A0X0"), ("h097", "A0V8"), ("h097", "A0VQ"),
}


def _version_at_least(value: str, minimum: tuple[int, ...]) -> bool:
    text = str(value or "").strip().lstrip("Vv")
    try:
        parts = tuple(int(part) for part in text.split("."))
    except ValueError:
        return False
    width = max(len(parts), len(minimum))
    return parts + (0,) * (width - len(parts)) >= minimum + (0,) * (width - len(minimum))


def apply_source_decisions(
    record: dict,
    tower_id: str,
    map_sha256: str,
    object_damage,
    map_version: str = "",
) -> None:
    decisions = []

    def select(field, value, ability_id):
        record["actual_data"][field] = value
        record["comparison_fields"][field] = value
        record["comparison_fields"][f"ability:{ability_id}:{field}"] = value
        for ability in record["abilities"]:
            if ability["ability_id"] == ability_id:
                ability["actual_data"][field] = value

    script_fingerprint = str((record.get("comparison_fields") or {}).get("script.fingerprint") or "")
    if tower_id == "h004" and record["skill_id"] == "A0A8" and map_sha256 in REVIEWED_MAP_HASHES:
        ability = next((value for value in record["abilities"] if value["ability_id"] == "A0A8"), {})
        raw = ability.get("raw_values") or {}
        # Identity is pinned to exact reviewed maps; use extracted values, not a fixed damage constant.
        selected = object_damage({"code": "AHbh", **raw}, [])
        if not selected.get("damage"):
            raise ValueError("Reviewed group-attack object damage is missing")
        previous = record["actual_data"]["damage"]
        select("damage", selected["damage"], "A0A8")
        previous_effect = record["actual_data"].get("effect")
        if previous_effect:
            select("effect", f"对象重击：{selected.get('probability', '未找到')}触发；{selected['damage']}；眩晕{record['actual_data'].get('duration', '未找到')}；对象范围{record['actual_data'].get('range', '未找到')}", "A0A8")
        record["review_notes"] = [note for note in record["review_notes"] if note != previous]
        record["needs_manual_review"] = bool(record["review_notes"] or record["unresolved_fields"])
        decisions.append({
            "field": "damage", "sourceKind": "user_source_preference", "date": "2026-09-03",
            "statement": "群攻的参数以你查到的为准", "selectedSource": "object_parameters",
                "originalValue": previous, "selectedValue": selected["damage"], "runtimeVerified": False,
                "scope": "exact_reviewed_source_sha256", "sourceSha256": map_sha256,
            "originalEffect": previous_effect,
        })
    if tower_id == "n00W" and record["skill_id"] == "A06W" and map_sha256 == LATEST_CONFIRMED_MAP:
        previous = record["actual_data"]["resource_cost"]
        if previous != "0点魔法（用户确认）":
            select("resource_cost", "0点魔法（用户确认）", "A06W")
            decisions.append({
                "field": "resource_cost", "sourceKind": "user_confirmation", "date": "2026-09-03",
                "statement": "天神的雷霆一击在后面的版本施法消耗就是0", "selectedValue": "0点魔法",
                "originalValue": previous, "scope": "exact_reviewed_source_sha256", "sourceSha256": map_sha256,
            })
    if (tower_id, record["skill_id"]) in REVIEWED_CONFIGURATION_SKILLS:
        contract = record.get("mechanism_contract") or {}
        primary = [item for item in contract.get("mechanisms", []) if item.get("bindingRole") == "primary"]
        if primary and not any(item["role"] == "combat" for item in primary):
            record["field_applicability"] = {
                "damage": "配置/升级按钮不独立造成伤害；已有数值属于被配置的战斗效果",
                "damage_type": "被配置战斗效果的类型，不是本按钮的直接伤害类型",
                "targets": "对象按钮过滤与最终战斗目标分开",
            }
            for field in ("damage", "damage_type"):
                if record["actual_data"].get(field) == "未找到":
                    select(field, "不适用（配置/升级按钮）", record["skill_id"])
                    record["unresolved_fields"] = [item for item in record["unresolved_fields"] if item != field]
            record["expected_fields"] = [item for item in record["expected_fields"] if item not in {"damage", "damage_type"}]
            record["review_notes"] = [note for note in record["review_notes"] if "伤害数值" not in note and "伤害类型" not in note]
            record["needs_manual_review"] = bool(record["review_notes"] or record["unresolved_fields"])
    if decisions:
        record["source_decisions"] = decisions
    elif (tower_id, record["skill_id"]) in {("h004", "A0A8"), ("n00W", "A06W")}:
        record["manual_decision_overlay"] = {"status": "pending_scope_verification", "sourceSha256": map_sha256, "scriptFingerprint": script_fingerprint, "applied": False}
