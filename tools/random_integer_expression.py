"""Bounded JASS integer RNG declarations, never a game RNG certification.

Support literal GetRandomInt and offset + ModuloInteger(sum of two literal
nonnegative draws, modulus). Keep the expression and every draw: replacing a
pair of draws with one would discard RNG consumption and distribution evidence.
"""
import re
from fractions import Fraction

_INTEGER = r"-?[0-9]{1,10}"
_DRAW = rf"GetRandomInt\(\s*({_INTEGER})\s*,\s*({_INTEGER})\s*\)"
_DRAW_NC = rf"GetRandomInt\(\s*{_INTEGER}\s*,\s*{_INTEGER}\s*\)"
_MOD_NC = rf"(?:{_INTEGER}\s*\+\s*)?ModuloInteger\(\s*{_DRAW_NC}\s*\+\s*{_DRAW_NC}\s*,\s*[0-9]{{1,4}}\s*\)"
_CONDITION = re.compile(rf"({_MOD_NC}|{_DRAW_NC})\s*==\s*({_INTEGER})")
_MIN_INTEGER, _MAX_INTEGER = -2147483648, 2147483647


def integer_random_expression(expression):
    raw = expression.strip()
    direct = re.fullmatch(_DRAW, raw)
    modulo = re.fullmatch(rf"(?:({_INTEGER})\s*\+\s*)?ModuloInteger\(\s*({_DRAW_NC})\s*\+\s*({_DRAW_NC})\s*,\s*([0-9]{{1,4}})\s*\)", raw)
    if direct:
        lower, upper = map(int, direct.groups())
        if not _MIN_INTEGER <= lower <= upper <= _MAX_INTEGER:
            return None
        return dict(expression=raw, kind="literal_draw", lower=lower, upper=upper,
                    draws=[dict(lower=lower, upper=upper)], drawCount=1,
                    weights=None, denominator=upper-lower+1,
                    scope="static_uniform_independent_draw_model", runtimeCertified=False)
    if not modulo:
        return None
    offset = int(modulo.group(1) or 0)
    modulus = int(modulo.group(4))
    draws = [dict(zip(("lower", "upper"), map(int, re.fullmatch(_DRAW, text).groups())))
             for text in modulo.group(2, 3)]
    # Negative JASS modulo and overflow are outside this finite contract.
    if (not 1 <= modulus <= 1024
            or any(d["lower"] < 0 or d["upper"] < d["lower"] for d in draws)
            or sum(d["upper"] for d in draws) > _MAX_INTEGER
            or not _MIN_INTEGER <= offset <= offset + modulus - 1 <= _MAX_INTEGER):
        return None
    counts = []
    for d in draws:
        width = d["upper"]-d["lower"]+1
        rows = [width//modulus]*modulus
        for n in range(width % modulus):
            rows[(d["lower"]+n) % modulus] += 1
        counts.append(rows)
    weights = [sum(counts[0][i]*counts[1][(r-i) % modulus] for i in range(modulus)) for r in range(modulus)]
    return dict(expression=raw, kind="modulo_sum", lower=offset, upper=offset+modulus-1,
                draws=draws, drawCount=2, weights=weights,
                denominator=(draws[0]["upper"]-draws[0]["lower"]+1)*(draws[1]["upper"]-draws[1]["lower"]+1),
                scope="static_uniform_independent_draw_model", runtimeCertified=False)


def outcome_probability(model, outcome):
    if not model["lower"] <= outcome <= model["upper"]:
        return Fraction(0)
    weight = 1 if model["weights"] is None else model["weights"][outcome-model["lower"]]
    return Fraction(weight, model["denominator"])


def integer_random_condition(line):
    """Recognize one complete supported equality, never a subexpression.

    RHS arithmetic/functions and Boolean compounds are outside this contract.
    Optional if/elseif ... then and balanced parentheses around the equality
    are syntax wrappers only. Inline JASS comments do not change the condition.
    """
    original = line.strip()
    if "\n" in original or "\r" in original:
        return None
    raw = original.split("//", 1)[0].strip()
    control = re.fullmatch(r"(?:if|elseif)\s+(.+?)\s+then", raw)
    expression = control.group(1).strip() if control else raw
    while expression.startswith("(") and expression.endswith(")"):
        depth = 0
        for index, char in enumerate(expression):
            depth += (char == "(") - (char == ")")
            if depth == 0:
                break
        if depth != 0 or index != len(expression) - 1:
            break
        expression = expression[1:-1].strip()
    match = _CONDITION.fullmatch(expression)
    if not match:
        return None
    outcome = int(match.group(2))
    if not _MIN_INTEGER <= outcome <= _MAX_INTEGER:
        return None
    model = integer_random_expression(match.group(1))
    if not model:
        return None
    return ({**model, "conditionExpression": line.strip()}, outcome)
