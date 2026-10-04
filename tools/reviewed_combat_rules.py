"""Source-reviewed, bounded combat fields for exact scripts.

No global-marker inference: a different script receives no reviewed fields.
The record stores source coordinates; raw descriptions remain in the artifact.
This is static source evidence, not an in-game certification.
"""
import hashlib
import json
from pathlib import Path


def reviewed_combat_rules(script):
    records = json.loads(Path(__file__).with_name('data').joinpath('reviewed-combat-rules.json').read_text(encoding='utf-8'))
    profile = records.get(hashlib.sha256(script.encode('utf-8')).hexdigest())
    if not profile:
        return {}
    return {ability: {'_reviewed_fields': row['fields'], '_source_lines': row['sourceLines']}
            for ability, row in profile['abilities'].items()}
