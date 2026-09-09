import manifest from '../../../assets/growth-tower-models/manifest.json';
import { getGrowthTowerModel } from './growth-tower-models.js';

describe('growth tower model assets', () => {
  it('resolves all 17 source-backed model images without substituting identities', () => {
    expect(manifest.records).toHaveLength(17);
    expect(new Set(manifest.records.map((record) => record.towerId)).size).toBe(17);
    for (const record of manifest.records) {
      const model = getGrowthTowerModel(record.towerId);
      expect(model?.url).toContain(`${record.towerId}.png`);
      expect(model?.ordinal).toBe(record.ordinal);
      expect(model?.total).toBe(17);
      expect(record.model.sha256).toMatch(/^[a-f0-9]{64}$/u);
      expect(record.imageSha256).toMatch(/^[a-f0-9]{64}$/u);
      expect(record.textures.length).toBeGreaterThan(0);
      expect(record.pixels.coverage).toBeGreaterThan(.015);
    }
  });

  it('does not invent a model for unknown or absent IDs', () => {
    expect(getGrowthTowerModel(null)).toBeNull();
    expect(getGrowthTowerModel('unknown')).toBeNull();
    expect(getGrowthTowerModel('N03I')).toBeNull();
  });
});
