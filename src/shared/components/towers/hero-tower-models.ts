const modules = import.meta.glob('../../../assets/hero-tower-models/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const images = new Map(Object.entries(modules).map(([path, url]) => [path.split('/').pop(), url]));
const towerIds = [
  'h08O', 'h098', 'h073', 'h097', 'h093', 'h08B', 'h07P', 'h086', 'h072',
  'h06T', 'h06A', 'h06L', 'h061', 'h05R', 'h05Z', 'h075', 'h05N', 'h06P',
  'h07E', 'h03R', 'h05I', 'h03F', 'h01F', 'h04N', 'h03L', 'h050', 'h05F',
  'h059', 'h04O', 'h006', 'h05D', 'h035', 'h00C', 'h05M', 'h05X',
] as const;
const models = new Map<string, { url: string | undefined; ordinal: number; total: number }>(towerIds.map((towerId, index) => [towerId, {
  url: images.get(`${towerId}.png`),
  ordinal: index + 1,
  total: towerIds.length,
}]));

export function getHeroTowerModel(towerId: string | null) {
  if (!towerId) return null;
  const model = models.get(towerId);
  return model?.url ? { ...model, url: model.url } : null;
}
