export interface BeastmasterLockConfiguration { enabled: boolean; selectedSkillId: string }
export interface BeastmasterLockState extends BeastmasterLockConfiguration {
  programVersion: string;
  mapVersion: string;
  mapSha256: string;
  warcraftVersion: string;
  gameDllSha256: string;
  warcraftExeSha256?: string;
  stormDllSha256?: string;
  resolvedSkillIndex?: number;
  patchSha256?: string;
  profileName?: string;
  compatibility?: { runtime: string; map: string; loader: string; flow: string; patch: string; reasons: string[] };
  configHash: string;
  supported: boolean;
  configurationLocked: boolean;
  runtimeState: string;
  runtimeMessage: string;
  liveVerification: 'READY_FOR_LIVE_TEST';
  metrics: { primaryHits: number; secondaryHits: number; applyChecks: number; applyFailures: number;
    lastOriginal: number; lastFinal: number; seventhPreserved: number };
}
export const beastmasterLockSkills = [{ name: '点金术', id: 'A0SO' }] as const;
