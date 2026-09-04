export type VersionAuditMode = 'rolling' | 'full-history';

export interface VersionAuditPolicy {
  schemaVersion: 1;
  defaultMode: VersionAuditMode;
  rollingWindowSize: number;
  dateBasis: 'fileModifiedAt_then_createdAt';
  regressionPairs: Array<{
    baselineVersion: string;
    currentVersion: string;
    reason: string;
  }>;
}

export interface VersionAuditMap {
  id: string;
  version: string;
  fileModifiedAt?: string | null;
  createdAt: string;
}

export interface VersionAuditPair<T extends VersionAuditMap> {
  baseline: T;
  current: T;
  sources: Array<'rolling-window' | 'fixed-regression' | 'full-history'>;
  regressionReason?: string;
}

export interface VersionAuditPlan<T extends VersionAuditMap> {
  mode: VersionAuditMode;
  orderedMaps: T[];
  rollingWindow: T[];
  pairs: Array<VersionAuditPair<T>>;
}

function chronological<T extends VersionAuditMap>(left: T, right: T): number {
  const leftDate = left.fileModifiedAt || left.createdAt;
  const rightDate = right.fileModifiedAt || right.createdAt;
  return leftDate.localeCompare(rightDate)
    || left.version.localeCompare(right.version, undefined, { numeric: true })
    || left.id.localeCompare(right.id);
}

export function validateVersionAuditPolicy(value: unknown): VersionAuditPolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('版本审计策略结构无效');
  }
  const policy = value as Partial<VersionAuditPolicy>;
  if (policy.schemaVersion !== 1
    || (policy.defaultMode !== 'rolling' && policy.defaultMode !== 'full-history')
    || !Number.isInteger(policy.rollingWindowSize)
    || Number(policy.rollingWindowSize) < 2
    || policy.dateBasis !== 'fileModifiedAt_then_createdAt'
    || !Array.isArray(policy.regressionPairs)) {
    throw new Error('版本审计策略字段无效');
  }
  const identities = new Set<string>();
  for (const pair of policy.regressionPairs) {
    if (!pair?.baselineVersion || !pair.currentVersion || !pair.reason
      || pair.baselineVersion === pair.currentVersion) {
      throw new Error('版本审计策略包含无效固定回归对');
    }
    const identity = `${pair.baselineVersion}\0${pair.currentVersion}`;
    if (identities.has(identity)) throw new Error('版本审计策略包含重复固定回归对');
    identities.add(identity);
  }
  return policy as VersionAuditPolicy;
}

export function parseVersionAuditMode(value: string): VersionAuditMode {
  if (value === 'rolling' || value === 'full-history') return value;
  throw new Error(`不支持的版本审计模式：${value}`);
}

export function latestVersionWindow<T extends VersionAuditMap>(
  maps: readonly T[],
  windowSize: number,
): T[] {
  if (maps.length < windowSize) {
    throw new Error(`地图版本只有 ${maps.length} 个，无法建立最新 ${windowSize} 版滚动窗口`);
  }
  return [...maps].sort(chronological).slice(-windowSize);
}

export function buildVersionAuditPlan<T extends VersionAuditMap>(
  maps: readonly T[],
  policy: VersionAuditPolicy,
  mode: VersionAuditMode,
): VersionAuditPlan<T> {
  const orderedMaps = [...maps].sort(chronological);
  const versions = new Map<string, T>();
  for (const map of orderedMaps) {
    if (versions.has(map.version)) {
      throw new Error(`地图版本不唯一，无法建立审计计划：${map.version}`);
    }
    versions.set(map.version, map);
  }
  const rollingWindow = latestVersionWindow(orderedMaps, policy.rollingWindowSize);
  const pairMap = new Map<string, VersionAuditPair<T>>();
  const addPair = (
    baseline: T,
    current: T,
    source: VersionAuditPair<T>['sources'][number],
    regressionReason?: string,
  ) => {
    const baselineIndex = orderedMaps.findIndex((map) => map.id === baseline.id);
    const currentIndex = orderedMaps.findIndex((map) => map.id === current.id);
    if (baselineIndex >= currentIndex) {
      throw new Error(`审计版本顺序无效：${baseline.version} → ${current.version}`);
    }
    const identity = `${baseline.id}\0${current.id}`;
    const existing = pairMap.get(identity);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (regressionReason) existing.regressionReason = regressionReason;
      return;
    }
    pairMap.set(identity, {
      baseline,
      current,
      sources: [source],
      ...(regressionReason ? { regressionReason } : {}),
    });
  };

  const matrix = mode === 'full-history' ? orderedMaps : rollingWindow;
  for (let oldIndex = 0; oldIndex < matrix.length - 1; oldIndex += 1) {
    for (let newIndex = oldIndex + 1; newIndex < matrix.length; newIndex += 1) {
      addPair(
        matrix[oldIndex]!,
        matrix[newIndex]!,
        mode === 'full-history' ? 'full-history' : 'rolling-window',
      );
    }
  }

  if (mode === 'rolling') {
    for (const configured of policy.regressionPairs) {
      const baseline = versions.get(configured.baselineVersion);
      const current = versions.get(configured.currentVersion);
      if (!baseline || !current) {
        throw new Error(
          `固定回归对缺少地图：${configured.baselineVersion} → ${configured.currentVersion}`,
        );
      }
      addPair(baseline, current, 'fixed-regression', configured.reason);
    }
  }

  const indexById = new Map(orderedMaps.map((map, index) => [map.id, index]));
  const pairs = [...pairMap.values()].sort((left, right) => (
    Number(indexById.get(left.baseline.id)) - Number(indexById.get(right.baseline.id))
    || Number(indexById.get(left.current.id)) - Number(indexById.get(right.current.id))
  ));
  return { mode, orderedMaps, rollingWindow, pairs };
}
