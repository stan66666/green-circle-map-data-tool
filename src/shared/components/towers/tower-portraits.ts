import portraitManifest from '../../../assets/tower-portraits/manifest.json';

const portraitModules = import.meta.glob('../../../assets/tower-portraits/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const portraitByTowerId = new Map<string, string>();
const portraitByTowerName = new Map<string, string>();

for (const [path, url] of Object.entries(portraitModules)) {
  const fileName = path.split('/').pop();
  if (!fileName) continue;
  portraitByTowerId.set(fileName.replace(/\.png$/u, ''), url);
}

function normalizedTowerNames(value: string): string[] {
  const compact = value.replace(/\s+/gu, '').trim();
  const withoutLevel = compact.replace(/(?:1级|满级|MAX)$/iu, '');
  const values = new Set([compact, withoutLevel]);
  for (const name of [...values]) {
    if (!name) continue;
    values.add(name.endsWith('塔') ? name.slice(0, -1) : `${name}塔`);
  }
  return [...values].filter(Boolean);
}

for (const record of portraitManifest.records) {
  const category = record.category === 'hero' ? '英雄塔' : '成长塔';
  const url = portraitByTowerId.get(record.towerId);
  if (!url) continue;
  for (const name of normalizedTowerNames(record.towerName)) {
    portraitByTowerName.set(`${category}:${name}`, url);
  }
}

export function getTowerPortraitUrl(towerId: string | null): string | null {
  if (!towerId) return null;
  return portraitByTowerId.get(towerId) ?? null;
}

export function getTowerPortraitUrlByName(
  towerName: string,
  category: '英雄塔' | '成长塔',
): string | null {
  for (const name of normalizedTowerNames(towerName)) {
    const url = portraitByTowerName.get(`${category}:${name}`);
    if (url) return url;
  }
  return null;
}
