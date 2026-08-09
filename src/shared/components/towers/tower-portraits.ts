const portraitModules = import.meta.glob('../../../assets/tower-portraits/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const portraitByTowerId = new Map<string, string>();

for (const [path, url] of Object.entries(portraitModules)) {
  const fileName = path.split('/').pop();
  if (!fileName) continue;
  portraitByTowerId.set(fileName.replace(/\.png$/u, ''), url);
}

export function getTowerPortraitUrl(towerId: string | null): string | null {
  if (!towerId) return null;
  return portraitByTowerId.get(towerId) ?? null;
}
