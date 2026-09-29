const modules = import.meta.glob('../../../assets/growth-tower-models/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const images = new Map(Object.entries(modules).map(([path, url]) => [path.split('/').pop(), url]));
const towerIds = ['h02S', 'n041', 'n03I', 'n01T', 'n069', 'n00W', 'n05Q', 'h03C', 'h043', 'h046', 'h03U', 'n02F', 'h00Z', 'h01Y', 'n009', 'n06N', 'n078', 'hID1'] as const;
const models = new Map<string, { url: string | undefined; ordinal: number; total: number }>(towerIds.map((towerId, index) => [towerId, {
  url: images.get(`${towerId}.png`),
  ordinal: index + 1,
  total: towerIds.length,
}]));

export function getGrowthTowerModel(towerId: string | null) {
  if (!towerId) return null;
  const model = models.get(towerId);
  return model?.url ? { ...model, url: model.url } : null;
}
