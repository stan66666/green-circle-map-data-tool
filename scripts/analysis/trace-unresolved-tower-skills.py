"""Print compact JASS execution evidence for the unresolved tower skills."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'app_data/maps/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3map.j'
ABILITIES = {
    'A0JC': '41304A43', 'A0JB': '41304A42', 'A0JE': '41304A45',
    'A0NC': '41304E43', 'A0O0': '41304F30', 'A0QI': '41305149',
    'A056': '41303536', 'A03O': '4130334F', 'A0CB': '41304342',
    'A0KQ': '41304B51', 'A06W': '41303657', 'A0BB': '41304242',
    'A0BA': '41304241', 'A0B8': '41304238', 'A0C1': '41304331',
    'A0CH': '41304348',
}
text = SCRIPT.read_text(encoding='utf-8')
functions = list(re.finditer(r'function ([^ ]+) takes[^\n]*\n.*?endfunction', text, re.S))
for ability, literal in ABILITIES.items():
    print(f'### {ability}')
    for match in functions:
        body = match.group()
        if '$' + literal not in body or not any(key in body for key in ('UnitDamage', 'SetUnitState', 'SetWidgetLife')):
            continue
        print(text[:match.start()].count('\n') + 1, match.group(1))
        for line in body.splitlines():
            if any(token in line for token in ('UnitDamage', 'set ', 'if ', 'return ')):
                print(line)

print('### ALL VERSION SEMANTIC VARIANTS')
selectors = {
    'sacred': lambda b: '$41303536' in b and 'C2[' in b,
    'sword': lambda b: 'set GI=' in b and '$4130334F' in b,
    'classified_cast': lambda b: '$41304331' in b and '$41304348' in b and 'FP[' in b,
    'classified_crit': lambda b: '$41304342' in b and 'Ky[' in b and 'GetAttackedUnitBJ' in b,
    'divine': lambda b: '$41304B51' in b and 'set HQ[' in b,
    'divine_clap': lambda b: '$41303657' in b and 'set XG=' in b,
    'centaur': lambda b: '$41304238' in b and '$41304241' in b and '$41304242' in b and 'K1[' in b,
    'alchemy': lambda b: '$41304E43' in b and 'IR=' in b,
    'demon': lambda b: 'GetHeroAgi(Ud,false)' in b and 'GetHeroLevel(Ud)' in b,
    'tank': lambda b: 'GetUnitStateSwap(ConvertUnitState(21),UO)' in b,
    'shenhuan': lambda b: '$6E303633' in b and '$6E303634' in b and '$6E303635' in b and 'UnitDamagePointLoc' in b,
}
for name, selector in selectors.items():
    variants = {}
    for path in (ROOT / 'app_data/maps').glob('*/artifacts/raw/war3map.j'):
        source = path.read_text(encoding='utf-8')
        matches = [m.group() for m in re.finditer(r'function ([^ ]+) takes[^\n]*\n.*?endfunction', source, re.S) if selector(m.group())]
        lines = [line.strip() for body in matches for line in body.splitlines()
                 if 'UnitDamage' in line or (line.startswith('set ') and any(x in line for x in ('GI=', 'GJ=', 'GK=', 'FP[', 'Ky[', 'HQ[', 'HR[', 'OR[', 'K1[', 'IR=', 'C2['))) or ('if Get' in line and any(x in line for x in ('RandomInt', 'HeroStat', 'HeroAgi', 'UnitUserData')))]
        signature = '\n'.join(lines)
        variants.setdefault(signature, []).append(path.parts[-4])
    print('\n##', name, len(variants))
    for index, (signature, maps) in enumerate(variants.items(), 1):
        print('variant', index, maps)
        print(signature)
