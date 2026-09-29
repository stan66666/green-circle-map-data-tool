import portraitManifest from '../../../assets/tower-portraits/manifest.json';
import { getTowerPortraitUrlByName } from './tower-portraits.js';

describe('塔头像中文名称索引', () => {
  it('按英雄塔中文名找到地图模型头像', () => {
    expect(getTowerPortraitUrlByName('水魔', '英雄塔')).toContain('h04N');
  });

  it('成长塔名称省略塔字时仍能找到对应头像', () => {
    expect(getTowerPortraitUrlByName('剑圣', '成长塔')).toContain('h02S');
  });

  it('V9.0.1 新增冰龙塔使用地图指定头像', () => {
    expect(getTowerPortraitUrlByName('冰龙', '成长塔')).toContain('hID1');
  });

  it('不跨英雄塔和成长塔类别猜测头像', () => {
    expect(getTowerPortraitUrlByName('水魔', '成长塔')).toBeNull();
  });

  it('全部已打包塔模型都能按中文名和分类命中头像', () => {
    for (const record of portraitManifest.records) {
      const category = record.category === 'hero' ? '英雄塔' : '成长塔';
      expect(getTowerPortraitUrlByName(record.towerName, category)).toContain(record.towerId);
    }
  });
});
