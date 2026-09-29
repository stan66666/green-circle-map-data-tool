const knownModelLabels: Record<string, string> = {
  pandarenbrewmaster: '酒仙熊猫模型',
  stormpandarenbrewmaster: '风暴熊猫模型',
  earthpandarenbrewmaster: '大地熊猫模型',
  firepandarenbrewmaster: '火焰熊猫模型',
  thecaptain: '人族队长模型',
  necromancer: '亡灵巫师模型',
};

export function monsterModelLabel(modelPath: string): string {
  const normalized = modelPath.replace(/\\/gu, '/').replace(/\.(?:mdl|mdx)$/iu, '');
  const modelName = normalized.split('/').filter(Boolean).at(-1) ?? '';
  return knownModelLabels[modelName.toLowerCase()] ?? (modelName ? `${modelName}模型` : '');
}
