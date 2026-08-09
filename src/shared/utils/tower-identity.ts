interface TowerIdentityInput {
  internalId?: string | null;
  legacyId?: string | null;
  name: string;
  type: string;
  level: number | null;
}

export function buildTowerIdentity(input: TowerIdentityInput): string {
  const internalId = input.internalId?.trim();
  if (internalId) {
    return `internal:${internalId}`;
  }

  const legacyId = input.legacyId?.trim();
  if (legacyId) {
    return `legacy:${legacyId}`;
  }

  return `composite:${input.name.trim()}|${input.type.trim()}|${input.level ?? '未填写'}`;
}
