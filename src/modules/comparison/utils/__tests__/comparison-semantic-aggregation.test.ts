import { aggregateSemanticChanges } from '../comparison-semantic-aggregation.js';

const row = (fieldId: string, oldValue: string, newValue: string, skillId = 'A001', field = '冷却') => ({
  field, oldValue, newValue, identity: { entityId: 'h001', skillId, fieldId },
});

it('bound cooldown levels aggregate once with all original rows retained, in either direction', () => {
  const rows = [{ ...row('cooldown', '一级 1秒；二级 1秒；三级 1秒', '一级 5秒；二级 5秒；三级 5秒'),
    engineBinding: {abilityId:'A001',engineFields:['Cool1','Cool2','Cool3']} },
    ...[1, 2, 3].map(n => row(`value.Cool${n}`, '1.0', '5.0'))];
  for (const input of [rows, rows.map(r => ({ ...r, oldValue: r.newValue, newValue: r.oldValue }))]) {
    expect(aggregateSemanticChanges(input)).toMatchObject({ changes: [input[0]], projections: input.slice(1) });
  }
});

it('matching cooldown numbers without proven engine bindings do not aggregate', () => {
  const rows = [row('cooldown', '1秒', '5秒'), row('value.Cool1', '1.0', '5.0')];
  expect(aggregateSemanticChanges(rows).changes).toEqual(rows);
});

it('does not merge coincident numbers across abilities, forms, or weapon slot 2', () => {
  const rows = [row('cooldown', '1秒', '5秒'), row('value.Cool1', '1.0', '5.0', 'A002'),
    row('unit.form:H001:attack_interval', '1', '2', '', '攻击间隔'),
    row('unit.form:H001:weapon:1:attack_interval', '1', '2', '', '攻击间隔'),
    row('unit.form:H001:weapon:2:attack_interval', '1', '2', '', '攻击间隔'),
    row('unit.form:H002:weapon:1:attack_interval', '1', '2', '', '攻击间隔')];
  expect(aggregateSemanticChanges(rows).changes).toEqual(rows.filter((_, i) => i !== 3));
});

it('unchanged semantic values are evidence; unrelated prose changes remain independent', () => {
  const rows = [row('attack_type', '混乱', '混乱', 'A001', '攻击类型'),
    row('cooldown', '12秒', '14秒'),
    row('description', '伤害12点', '伤害14点', 'A001', '游戏内中文说明')];
  expect(aggregateSemanticChanges(rows)).toEqual({ changes: rows.slice(1), projections: rows.slice(0, 1) });
});
