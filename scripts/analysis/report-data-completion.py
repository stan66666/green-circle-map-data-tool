"""Record actual before/after changes and unresolved fields after rebuilding."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from audit_page_skill_data import audit
from packaging_history import HistoryStore
from storage_lifecycle import TaskWorkspace

MAP = '017fa366-23ee-4d51-9cfd-d238667d3cf1'
RUN = ROOT / '.packaging/data-completion-2026-09-11'
BEFORE = RUN / 'before' / MAP / 'artifacts'
RESTORED_RUN = None
RESTORE_WORKSPACE = None
if not BEFORE.exists():
    history = HistoryStore(ROOT)
    manifest = history.snapshots_root / 'data-completion-2026-09-11' / 'manifest.json'
    if not manifest.is_file():
        raise FileNotFoundError(f'未找到旧态工件或 CAS snapshot：{BEFORE}')
    RESTORE_WORKSPACE = TaskWorkspace(ROOT, 'restore historical data-completion report input', auto_finish_on_exit=True)
    RESTORED_RUN = RESTORE_WORKSPACE.path / 'restored-history'
    history.restore('data-completion-2026-09-11', RESTORED_RUN)
    BEFORE = RESTORED_RUN / 'before' / MAP / 'artifacts'
AFTER = ROOT / 'app_data/maps' / MAP / 'artifacts'
OUT = ROOT / 'docs/audits/data-completion-2026-09-11'
OUT.mkdir(parents=True, exist_ok=True)

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def abilities(root):
    result = {}
    def walk(value):
        if isinstance(value, dict):
            if 'abilityId' in value and 'actualEffectText' in value:
                result[value['abilityId']] = value
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)
    walk(read(root / 'monsters/monster_repository.json'))
    return result

old, new = abilities(BEFORE), abilities(AFTER)
monster_changes = [{'id': key, 'name': value['name'],
                    'before': old.get(key, {}).get('actualEffectText', ''),
                    'after': value.get('actualEffectText', '')}
                   for key, value in new.items()
                   if old.get(key, {}).get('actualEffectText', '') != value.get('actualEffectText', '')]
tower_changes = []
unbalanced = []
for category in ('hero', 'growth'):
    for path in sorted((AFTER / f'tower_database/{category}_towers').glob('*.json')):
        current = read(path)
        previous = read(BEFORE / path.relative_to(AFTER))
        old_skills = {skill['skill_id']: skill for skill in previous.get('skills', [])}
        for skill in current.get('skills', []):
            for field, value in skill.get('actual_data', {}).items():
                before = old_skills.get(skill['skill_id'], {}).get('actual_data', {}).get(field)
                if before != value:
                    tower_changes.append({'tower': current.get('tower', {}).get('tower_name', path.stem), 'skill': skill.get('name', skill['skill_id']), 'id': skill['skill_id'], 'field': field, 'before': before, 'after': value})
                if field == 'damage' and isinstance(value, str) and (value.count('(') != value.count(')') or value.count('（') != value.count('）')):
                    unbalanced.append({'tower': current.get('tower', {}).get('tower_name', path.stem), 'skill': skill.get('name', skill['skill_id']), 'value': value})

page_audit = audit(AFTER)
for name, data in [('page-audit', page_audit), ('monster-changes', monster_changes), ('tower-changes', tower_changes), ('unbalanced-formulas', unbalanced)]:
    (OUT / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
lines = ['# 数据补齐记录（2026-09-11）', '',
         '已按同一版解析器重建当前登记的 V8.7.5、V8.7.9、V8.8.1、V8.8.2；地图来源文件未改动。', '',
         f'最新地图新增或完善 {len(monster_changes)} 种怪物能力的实际效果说明，更新 {len(tower_changes)} 个塔技能展示字段。逐项旧值、新值见同目录 JSON。', '',
         '## 新增或完善的怪物技能说明', '']
for entry in monster_changes:
    lines.append(f"- {entry['name']}（{entry['id']}）：{entry['after']}")
lines += ['', '## 补出的塔技能公式与高等级召唤数据', '']
for entry in tower_changes:
    if entry['field'] != 'damage':
        continue
    if ('没有完整' in str(entry['before']) and not any(marker in str(entry['after']) for marker in ['没有完整', '玩家系数'])) or '召唤单位攻击力' in str(entry['after']):
        lines.append(f"- {entry['tower']} · {entry['skill']}：{entry['after']}")
lines += ['', '同时修正基础属性与总属性的区分、取整与随机区间表达，以及嵌套公式被截断的问题。']
lines += ['', '## 对比覆盖修复', '',
          '- 补入等级、移动速度、攻击间隔、攻击类型、攻击范围、攻击目标、武器类型和启用状态。',
          '- 技能变化包含冷却、范围、持续时间、目标、伤害类型和追加伤害公式。',
          '- 宝宝随机技能池独有的变化单独报告，不计入怪物数量。',
          '- 仅一个版本提取到的塔技能字段不再直接跳过，明确标为待核对。', '',
          '## 仍待核实', '',
          '下列统计按较严格规则计入未知系数、未完成公式及缺失参数，不代表所有伤害公式已经补齐。']
for key, label in [('hero', '英雄塔'), ('growth', '成长塔'), ('monster', '怪物')]:
    data = page_audit['categories'][key]
    lines.append(f"- {label}：{data['reviewCount']} 条技能记录仍需核实。")
lines += [f"- 怪物技能尚无实际效果说明：{page_audit['categories']['monster']['missingActualEffectCount']} 条。", f'- 另有 {len(unbalanced)} 条塔伤害公式括号不完整，保留原来源待核实。', '',
          '没有用猜测的魔兽原生默认值填充自定义技能缺失字段。原始技能文案、脚本证据与未知参数仍分开保留。', '',
          f'更新前数据备份：{RUN / "before"}']
(OUT / '完成内容与剩余缺口.md').write_text('\n'.join(lines), encoding='utf-8')
print(json.dumps({'monsterDescriptionsChanged': len(monster_changes), 'towerFieldsChanged': len(tower_changes), 'remaining': {k: v['reviewCount'] for k,v in page_audit['categories'].items()}, 'unbalancedFormulas': len(unbalanced)}, ensure_ascii=False))
if RESTORE_WORKSPACE:
    RESTORE_WORKSPACE.finish(succeeded=True)
