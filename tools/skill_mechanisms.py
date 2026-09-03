"""Source-backed operation contracts; raw expressions are never executed."""

from __future__ import annotations

import json
import re
from collections import defaultdict


RAWCODE = r"(?:\$[0-9A-Fa-f]{8}|'[^']{4}')"
SPELL_ID = re.compile(rf"GetSpellAbilityId\(\)\s*==\s*({RAWCODE})")
DAMAGE_CALLS = {"UnitDamageTargetBJ": (2, 3, 4), "UnitDamagePointLoc": (4, 5, 6), "UnitDamageTarget": (2, 5, 6)}
RESOURCE_STATES = {"PLAYER_STATE_RESOURCE_GOLD": "gold", "PLAYER_STATE_RESOURCE_LUMBER": "lumber"}


def rawcode(value: str) -> str:
    if value.startswith("'"):
        return value[1:-1]
    return int(value[1:], 16).to_bytes(4, "big").decode("latin1")


def code_text(value: str) -> str:
    # Ignore quoted UI text and comments when identifying executable operations.
    return re.sub(r'"(?:[^"\\]|\\.)*"|//[^\n]*', '""', value)


def canonical_operations(conditions: list[str], operations: list[dict], variables=None, script_functions=()) -> dict:
    if variables is None:
        variables = {}

    def normalize(value):
        if isinstance(value, list):
            return [normalize(item) for item in value]
        if isinstance(value, dict):
            return {key: normalize(item) for key, item in value.items() if key not in {"source_line", "source_function"}}
        if not isinstance(value, str):
            return value
        def replace(match):
            if match.group(1):
                return match.group(1)
            if match.group(2):
                return ""
            token = match.group()
            is_call = value[match.end():].lstrip().startswith("(")
            if token in {"true", "false", "and", "or", "not", "null"} or token.startswith("bj_") or (token.isupper() and "_" in token) or (is_call and token not in script_functions):
                return token
            # Literal rawcodes and API calls are identities; similar variable names are not.
            return variables.setdefault(token, f"v{len(variables) + 1}")
        return re.sub(r'("(?:[^"\\]|\\.)*"|\$[0-9A-Fa-f]{8}|\'[^\']{4}\')|(\s+)|(\b[A-Za-z_]\w*\b)', replace, value)

    # Only expression fields need alpha normalization, not contract labels.
    expressions = {"conditions": conditions, "operations": [
        {key: value for key, value in operation.items() if key in {"expression", "attackType", "damageType", "target", "player", "value", "arguments"}}
        for operation in operations
    ]}
    normalized = normalize(expressions)
    for before, after in zip(operations, normalized["operations"]):
        for key in ("kind", "resource", "abilityId", "operation"):
            if key in before:
                after[key] = before[key]
    return normalized


def extract_mechanisms(script: str, parse_functions, split_arguments, balanced_call, shared_functions=()) -> dict[str, list[dict]]:
    functions = parse_functions(script)
    registrations = []
    for function in functions.values():
        triggers = defaultdict(dict)
        for row in function["lines"]:
            line = code_text(row["text"])
            match = re.search(r"TriggerRegisterAnyUnitEventBJ\s*\(\s*(\w+)\s*,\s*(EVENT_\w+)\s*\)", line)
            if match:
                triggers[match[1]]["event"] = match[2]
            match = re.search(r"TriggerAddCondition\s*\(\s*(\w+)\s*,\s*Condition\s*\(\s*function\s+(\w+)\s*\)\s*\)", line)
            if match:
                triggers[match[1]]["condition"] = match[2]
            match = re.search(r"TriggerAddAction\s*\(\s*(\w+)\s*,\s*function\s+(\w+)\s*\)", line)
            if match:
                triggers[match[1]].setdefault("actions", []).append(match[2])
        registrations.extend(triggers.values())

    result = defaultdict(list)
    seen = defaultdict(set)

    def inspect_rows(rows, inherited_conditions, inherited_ids, event, ancestry=()):
        frames = []
        conditions = list(inherited_conditions)
        active_ids = list(inherited_ids)
        for row in rows:
            text = row["text"].strip()
            match = re.match(r"(if|elseif)\s+(.+)\s+then$", text)
            if match:
                condition = match[2]
                if match[1] == "if":
                    frames.append({"conditions": conditions[:], "ids": active_ids[:], "previous": []})
                elif not frames:
                    continue
                frame = frames[-1]
                conditions = [*frame["conditions"], *[f"not({value})" for value in frame["previous"]], condition]
                ids = [rawcode(item) for item in SPELL_ID.findall(code_text(condition))]
                # Negative tests never establish an ability's positive identity.
                if re.search(r"\bnot\b", code_text(condition)) and ids:
                    ids = []
                active_ids = ids or frame["ids"][:]
                frame["previous"].append(condition)
                continue
            if text == "else" and frames:
                frame = frames[-1]
                conditions = [*frame["conditions"], *[f"not({value})" for value in frame["previous"]]]
                active_ids = frame["ids"][:]
                continue
            if text == "endif" and frames:
                frame = frames.pop()
                conditions, active_ids = frame["conditions"], frame["ids"]
                continue
            if not active_ids:
                continue
            operations = []
            role = ""
            call = re.match(r"call\s+(\w+)\s*\(", text)
            if call:
                name = call[1]
                args = split_arguments(balanced_call(text, name))
                if name in DAMAGE_CALLS and len(args) > max(DAMAGE_CALLS[name]):
                    amount, attack, damage = DAMAGE_CALLS[name]
                    operations.append({"kind": "damage", "expression": args[amount], "attackType": args[attack], "damageType": args[damage], "arguments": args})
                    role = "combat"
                elif name in {"SetPlayerStateBJ", "SetPlayerState"} and len(args) == 3 and args[1] in RESOURCE_STATES:
                    getter = balanced_call(args[2], "GetPlayerState")
                    if getter and split_arguments(getter) == args[:2]:
                        prefix = f"GetPlayerState({getter})"
                        tail = args[2][len(prefix):].strip() if args[2].startswith(prefix) else ""
                        if tail.startswith("-"):
                            operations.append({"kind": "resource_cost", "resource": RESOURCE_STATES[args[1]], "expression": tail[1:].strip(), "player": args[0]})
                            role = "resource_cost"
                elif name in {"UnitAddAbilityBJ", "UnitAddAbility", "SetUnitAbilityLevelSwapped", "SetUnitAbilityLevel", "IncUnitAbilityLevelSwapped"}:
                    literals = re.findall(RAWCODE, text)
                    if literals:
                        operations.append({"kind": "ability_change", "operation": name, "abilityId": rawcode(literals[0]), "arguments": args})
                        role = "learning" if "AddAbility" in name else "configuration"
                elif name in {"SetUnitLifePercentBJ", "SetUnitState", "SetUnitLifeBJ"}:
                    operations.append({"kind": "unit_state", "operation": name, "expression": ",".join(args)})
                    role = "configuration" if name == "SetUnitState" and len(args) > 1 and args[1] != "UNIT_STATE_LIFE" else "combat"
                # Follow only statically named synchronous calls and enumeration callbacks.
                children = []
                if name in functions and name not in ancestry:
                    children.append(name)
                if name in {"ForGroup", "ForForce", "EnumDestructablesInRect"}:
                    children.extend(re.findall(r"\bfunction\s+(\w+)", text))
                for child in children:
                    if child in functions and child not in ancestry and len(ancestry) < 8:
                        inspect_rows(functions[child]["lines"], conditions, active_ids, event, (*ancestry, child))
            assignment = re.match(r"set\s+([A-Za-z_]\w*(?:\[.*?\])?)\s*=\s*(.+)$", text)
            if assignment and not assignment[2].startswith('"') and re.search(rf"(?<![\w])\d|{RAWCODE}|ATTACK_TYPE_|DAMAGE_TYPE_|GetHeroStat|GetUnitAbilityLevel", assignment[2]) and not re.search(r"GetUnitLoc|CreateTrigger|CreateUnit|AddSpecialEffect", assignment[2]):
                operations.append({"kind": "assignment", "target": assignment[1], "value": assignment[2]})
                role = "configuration"
            if not operations:
                continue
            for ability_id in active_ids:
                identity = (row["line"], json.dumps(conditions, ensure_ascii=False))
                if identity in seen[ability_id]:
                    continue
                seen[ability_id].add(identity)
                result[ability_id].append({
                    "role": role, "event": event, "status": "inferred",
                    "conditions": conditions[:], "operations": operations,
                    "source_file": "raw/war3map.j", "source_line": row["line"],
                    "binding": "explicit_ability_condition", "executionScope": "conditional_operation_not_total_damage",
                })

    for registration in registrations:
        condition = functions.get(registration.get("condition"), {})
        returns = [row["text"].strip().removeprefix("return ") for row in condition.get("lines", []) if row["text"].strip().startswith("return ")]
        ids = list(dict.fromkeys(rawcode(value) for expression in returns for value in SPELL_ID.findall(code_text(expression))))
        # A combined OR condition identifies candidates, never all action statements.
        inherited = ids if len(ids) == 1 and not any(re.search(r"\bnot\b|\bor\b", code_text(value)) for value in returns) else []
        for action in registration.get("actions", []):
            if action in functions:
                inspect_rows(functions[action]["lines"], returns, inherited, registration.get("event", "unknown"), (action,))
                if action in shared_functions:
                    inspect_rows(functions[action]["lines"], returns, [f"runtime:{action}"], registration.get("event", "unknown"), (action,))
    for ability_id, records in result.items():
        counts = defaultdict(int)
        variables = {}
        for record in records:
            record["semantic"] = canonical_operations(record["conditions"], record["operations"], variables, functions)
            role = record["role"]
            counts[role] += 1
            record["id"] = f"{ability_id}:{role}:{counts[role]}"
    return dict(result)


def build_contract(ability_ids: list[str], index: dict[str, list[dict]]) -> dict:
    mechanisms = []
    for position, ability_id in enumerate(ability_ids):
        for value in index.get(ability_id, []):
            mechanisms.append({**value, "abilityId": ability_id, "bindingRole": "primary" if position == 0 else "auxiliary"})
    roles = sorted({item["role"] for item in mechanisms})
    return {
        "schemaVersion": 1, "roles": roles or ["unclassified"], "mechanisms": mechanisms,
        "coverage": "partial" if mechanisms else "unresolved",
        "scope": "source_operations_not_complete_execution_graph",
    }
