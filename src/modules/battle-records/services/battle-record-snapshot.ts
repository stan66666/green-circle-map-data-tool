import type {
  BattleRecord,
  BattleRecordGrowthTower,
  BattleRecordHeroTower,
  BattleRecordSnapshot,
  BattleRecordSnapshotType,
} from '../types/battle-record.js';
import { BattleRecordServiceError } from '../types/battle-record-service-error.js';

interface CreateSnapshotInput {
  snapshotType: BattleRecordSnapshotType;
  capturedAt: string;
  record: BattleRecord;
  growthTowers: BattleRecordGrowthTower[];
  heroTowers: BattleRecordHeroTower[];
}

export function createBattleRecordSnapshot(
  input: CreateSnapshotInput,
): BattleRecordSnapshot {
  return {
    schemaVersion: 1,
    snapshotType: input.snapshotType,
    capturedAt: input.capturedAt,
    battleRecord: structuredClone(input.record),
    growthTowers: structuredClone(input.growthTowers),
    heroTowers: structuredClone(input.heroTowers),
  };
}

export function parseBattleRecordSnapshot(value: unknown): BattleRecordSnapshot {
  let candidate: unknown = value;
  try {
    if (typeof value === 'string') {
      candidate = JSON.parse(value) as unknown;
    }
  } catch (error) {
    throw invalidSnapshot(error);
  }

  if (
    typeof candidate !== 'object' ||
    candidate === null ||
    !('schemaVersion' in candidate) ||
    candidate.schemaVersion !== 1 ||
    !('battleRecord' in candidate) ||
    !('growthTowers' in candidate) ||
    !Array.isArray(candidate.growthTowers) ||
    !('heroTowers' in candidate) ||
    !Array.isArray(candidate.heroTowers)
  ) {
    throw invalidSnapshot();
  }
  return candidate as BattleRecordSnapshot;
}

function invalidSnapshot(cause?: unknown): BattleRecordServiceError {
  return new BattleRecordServiceError({
    code: 'VALIDATION_FAILED',
    userMessage: '对局历史快照格式不受支持或内容已损坏。',
    context: { field: 'snapshot' },
    cause,
  });
}
