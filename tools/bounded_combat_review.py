"""Load explicitly reviewed local calculations for exact original maps and raw members.

Full gameplay, native wrappers and inherited values are outside this proof.
Every dependency must match; changing just one source member returns no overrides.
"""
import hashlib
import json
from pathlib import Path
from mammoth_damage_text import resolve_mammoth_damage

REGISTRY = Path(__file__).with_name('data')/'bounded-combat-reviews.json'

def sha(file):
    with file.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()

def load_bounded_combat_review(raw_dir, map_sha256):
    profile=json.loads(REGISTRY.read_text(encoding='utf-8')).get('maps',{}).get(map_sha256)
    if not profile:return {}
    raw_dir=Path(raw_dir)
    for name,digest in profile['dependencies'].items():
        file=raw_dir/name
        if Path(name).name != name or not file.is_file() or file.is_symlink() or sha(file)!=digest:return {}
    script=(raw_dir/'war3map.j').read_text(encoding='utf-8')
    mammoth=resolve_mammoth_damage(script,additional_reviewed_blocks=[profile['mammothBlockSha256']])
    if set(mammoth)!={'A0M8','A0MA'}:return {}
    result={}
    for ability,row in profile['abilities'].items():
        fields=dict(row['fields'])
        model=row['formulaModel']
        if ability in mammoth:
            fields['damage']=mammoth[ability]['text']
            model=mammoth[ability]['formula_model']
        result[ability]={'_reviewed_fields':fields, '_reviewed_source_lines':row['sourceLines'], '_source_lines':row['sourceLines'],
                         '_formula_coverage':{'status':'bounded','reason':'exact_original_and_raw_members_reviewed','proofId':row['proofId'],
                                              'towerId':row['towerId'],'mapSha256':map_sha256,'scope':'local_damage_call_arguments; not full upstream/native/gameplay coverage',
                                              'model':model,'remainingUnknowns':row['remainingUnknowns']}}
    return result
