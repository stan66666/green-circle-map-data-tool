import manifest from '../../../assets/growth-tower-models/manifest.json';
import { getGrowthTowerModel } from './growth-tower-models.js';

describe('growth tower model assets', () => {
  it('resolves all 18 source-backed model images without substituting identities', () => {
    expect(manifest.records).toHaveLength(18);
    expect(new Set(manifest.records.map((record) => record.towerId)).size).toBe(18);
    for (const record of manifest.records) {
      const model = getGrowthTowerModel(record.towerId);
      expect(model?.url).toContain(`${record.towerId}.png`);
      expect(model?.ordinal).toBe(record.ordinal);
      expect(model?.total).toBe(18);
      expect(record.model.sha256).toMatch(/^[a-f0-9]{64}$/u);
      expect(record.imageSha256).toMatch(/^[a-f0-9]{64}$/u);
      expect(record.textures.length).toBeGreaterThan(0);
      expect(record.pixels.coverage).toBeGreaterThan(.015);
    }
  });

  it('uses the V9.0.1 map-authored ice dragon model for 冰龙塔', () => {
    const record = manifest.records.find((item) => item.towerId === 'hID1');
    expect(record?.towerName).toBe('冰龙塔');
    expect(record?.model.path).toBe('war3mapImported\\V90IceDragonFloatT1.mdx');
    expect(record?.model.archive).toBe('qcloud_20196412.w3x');
    expect(getGrowthTowerModel('hID1')?.url).toContain('hID1.png');
  });

  it('does not invent a model for unknown or absent IDs', () => {
    expect(getGrowthTowerModel(null)).toBeNull();
    expect(getGrowthTowerModel('unknown')).toBeNull();
    expect(getGrowthTowerModel('N03I')).toBeNull();
  });
});
