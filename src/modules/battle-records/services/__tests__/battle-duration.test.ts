import {
  BattleDurationInputError,
  formatBattleDuration,
  parseBattleDurationParts,
} from '../battle-duration.js';

describe('formatBattleDuration', () => {
  it.each([
    [null, '未知'],
    [0, '0秒'],
    [59, '59秒'],
    [60, '1分钟'],
    [3661, '1小时1分钟1秒'],
  ] as const)('正确格式化 %s 秒', (seconds, expected) => {
    expect(formatBattleDuration(seconds)).toBe(expected);
  });
});

describe('parseBattleDurationParts', () => {
  it('三项全空返回 NULL，明确输入 0 返回 0', () => {
    expect(parseBattleDurationParts({ hours: '', minutes: '', seconds: '' })).toBeNull();
    expect(parseBattleDurationParts({ hours: '0', minutes: '', seconds: '' })).toBe(0);
  });

  it('把小时、分钟、秒统一转换为总秒数', () => {
    expect(parseBattleDurationParts({ hours: '1', minutes: '2', seconds: '3' })).toBe(3723);
  });

  it.each([
    [{ hours: '-1', minutes: '', seconds: '' }, 'hours'],
    [{ hours: '1.5', minutes: '', seconds: '' }, 'hours'],
    [{ hours: '', minutes: '60', seconds: '' }, 'minutes'],
    [{ hours: '', minutes: '', seconds: '60' }, 'seconds'],
    [{ hours: '', minutes: 'x', seconds: '' }, 'minutes'],
  ] as const)('拒绝非法时长 %j', (parts, field) => {
    expect(() => parseBattleDurationParts(parts)).toThrowError(
      expect.objectContaining<Partial<BattleDurationInputError>>({ field }),
    );
  });
});
