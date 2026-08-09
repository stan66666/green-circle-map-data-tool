import { buildMapDisplayLabel, formatMapModifiedAt } from '../map-display.js';

describe('地图修改时间中文称呼', () => {
  it('使用上海时区显示修改时间并标记最新地图', () => {
    expect(formatMapModifiedAt('2026-07-13T08:07:48.000Z')).toBe(
      '2026-07-13 16:07',
    );
    expect(
      buildMapDisplayLabel({
        mapName: 'qcloud_20192511',
        version: 'V8.7.2',
        fileModifiedAt: '2026-07-13T08:07:48.000Z',
        isLatest: true,
      }),
    ).toBe('V8.7.2（最新地图） · 2026-07-13 16:07 · qcloud_20192511');
  });

  it('没有可靠时间时明确显示未找到', () => {
    expect(formatMapModifiedAt(null)).toBe('修改时间未找到');
    expect(
      buildMapDisplayLabel({
        mapName: '未识别地图',
        version: '',
        fileModifiedAt: null,
        isLatest: false,
      }),
    ).toBe('版本待识别 · 修改时间未找到 · 未识别地图');
  });
});
