import manifest from '../../../assets/hero-tower-models/manifest.json';
import { getHeroTowerModel } from './hero-tower-models.js';

describe('hero tower model assets', () => {
  it('resolves all 35 source-traceable hero model images without cross-ID substitution', () => {
    expect(manifest.category).toBe('hero');
    expect(manifest.records).toHaveLength(35);
    expect(new Set(manifest.records.map((record) => record.towerId)).size).toBe(35);
    for (const record of manifest.records) {
      const model = getHeroTowerModel(record.towerId);
      expect(model?.url).toContain(`${record.towerId}.png`);
      expect(model?.ordinal).toBe(record.ordinal);
      expect(model?.total).toBe(35);
      expect(record.model.evidence.method).toBe('map-icon-to-base-unit-model');
      expect(record.model.evidence.mapArt).toMatch(/^ReplaceableTextures\\CommandButtons\\.+\.blp$/u);
      expect(record.model.sha256).toMatch(/^[a-f0-9]{64}$/u);
      expect(record.imageSha256).toMatch(/^[a-f0-9]{64}$/u);
      expect(record.textures.length).toBeGreaterThan(0);
      expect(record.pixels.coverage).toBeGreaterThan(.015);
    }
  });

  it('does not invent a model for unknown or absent IDs', () => {
    expect(getHeroTowerModel(null)).toBeNull();
    expect(getHeroTowerModel('unknown')).toBeNull();
    expect(getHeroTowerModel('H08O')).toBeNull();
  });
});
