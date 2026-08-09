import type {
  BattleRecordCreateInput,
  BattleRecordGrowthTowerInput,
  BattleRecordHeroTowerInput,
} from '../../modules/battle-records/types/battle-record.js';
import type {
  SafeIpcContext,
  SafeIpcResult,
} from '../../modules/battle-records/types/battle-record-client.js';
import { BattleRecordServiceError } from '../../modules/battle-records/types/battle-record-service-error.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ): void;
  removeHandler(channel: string): void;
}

interface BattleRecordServiceAdapter {
  createBattleRecord(input: BattleRecordCreateInput): { record: { id: string } };
  listActiveMapOptions(): unknown;
  listActiveGrowthTowerOptions(mapId: string): unknown;
  listActiveHeroTowerOptions(mapId: string): unknown;
}

interface RegisterBattleRecordIpcDependencies {
  ipc: IpcRegistrar;
  service: BattleRecordServiceAdapter;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

class IpcInputError extends Error {}

function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new IpcInputError('参数必须是对象');
  }
  return value as Record<string, unknown>;
}

function requiredString(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new IpcInputError('必填文本参数无效');
  }
  return value;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || typeof value === 'number') return value;
  throw new IpcInputError('数值参数无效');
}

function extraData(value: unknown): Record<string, unknown> {
  return objectValue(value);
}

function growthTowerInput(value: unknown): BattleRecordGrowthTowerInput {
  const input = objectValue(value);
  return {
    growthTowerId: requiredString(input.growthTowerId),
    finalLevel: nullableNumber(input.finalLevel),
    totalDamage: nullableNumber(input.totalDamage),
    kills: nullableNumber(input.kills),
    investment: nullableNumber(input.investment),
    extraData: extraData(input.extraData),
  };
}

function heroTowerInput(value: unknown): BattleRecordHeroTowerInput {
  const input = objectValue(value);
  return {
    heroTowerId: requiredString(input.heroTowerId),
    finalLevel: nullableNumber(input.finalLevel),
    totalDamage: nullableNumber(input.totalDamage),
    kills: nullableNumber(input.kills),
    investment: nullableNumber(input.investment),
    extraData: extraData(input.extraData),
  };
}

function createInput(value: unknown): BattleRecordCreateInput {
  const input = objectValue(value);
  if (!Array.isArray(input.growthTowers) || !Array.isArray(input.heroTowers)) {
    throw new IpcInputError('塔明细参数无效');
  }
  if (
    input.result !== 'success' &&
    input.result !== 'failure' &&
    input.result !== 'unfinished'
  ) {
    throw new IpcInputError('对局结果参数无效');
  }
  if (
    input.towerDataStatus !== 'not_recorded' &&
    input.towerDataStatus !== 'recorded'
  ) {
    throw new IpcInputError('塔状态参数无效');
  }
  return {
    mapId: requiredString(input.mapId),
    playedAt: requiredString(input.playedAt),
    difficulty: requiredString(input.difficulty),
    result: input.result,
    playerCount: nullableNumber(input.playerCount),
    durationSeconds: nullableNumber(input.durationSeconds),
    notes: typeof input.notes === 'string' ? input.notes : '',
    towerDataStatus: input.towerDataStatus,
    growthTowers: input.growthTowers.map(growthTowerInput),
    heroTowers: input.heroTowers.map(heroTowerInput),
  };
}

function safeContext(error: BattleRecordServiceError): SafeIpcContext {
  const entries = Object.entries(error.context).filter(
    (entry): entry is [string, string | number | boolean | null] =>
      entry[1] === null ||
      typeof entry[1] === 'string' ||
      typeof entry[1] === 'number' ||
      typeof entry[1] === 'boolean',
  );
  return Object.fromEntries(entries);
}

async function safely<T>(
  operation: string,
  run: () => T | Promise<T>,
  log: RegisterBattleRecordIpcDependencies['log'],
): Promise<SafeIpcResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof BattleRecordServiceError) {
      log({ operation, code: error.code, retryable: error.retryable });
      return {
        ok: false,
        error: {
          code: error.code,
          message: error.userMessage,
          retryable: error.retryable,
          safeContext: safeContext(error),
        },
      };
    }
    const invalid = error instanceof IpcInputError;
    log({
      operation,
      code: invalid ? 'VALIDATION_FAILED' : 'DATABASE_OPERATION_FAILED',
    });
    return {
      ok: false,
      error: {
        code: invalid ? 'VALIDATION_FAILED' : 'DATABASE_OPERATION_FAILED',
        message: invalid ? '请求参数无效。' : '操作失败，请稍后重试。',
        retryable: !invalid,
        safeContext: {},
      },
    };
  }
}

export function registerBattleRecordIpc({
  ipc,
  service,
  log,
}: RegisterBattleRecordIpcDependencies): void {
  const register = (
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };

  register(ipcChannels.battleRecordsCreate, (_event, input) =>
    safely(
      'battleRecords.create',
      () => ({ id: service.createBattleRecord(createInput(input)).record.id }),
      log,
    ),
  );
  register(ipcChannels.battleRecordsListActiveMaps, () =>
    safely(
      'battleRecords.listActiveMaps',
      () => service.listActiveMapOptions(),
      log,
    ),
  );
  register(
    ipcChannels.battleRecordsListGrowthTowersByMap,
    (_event, mapId) =>
      safely(
        'battleRecords.listGrowthTowersByMap',
        () => service.listActiveGrowthTowerOptions(requiredString(mapId)),
        log,
      ),
  );
  register(
    ipcChannels.battleRecordsListHeroTowersByMap,
    (_event, mapId) =>
      safely(
        'battleRecords.listHeroTowersByMap',
        () => service.listActiveHeroTowerOptions(requiredString(mapId)),
        log,
      ),
  );
}
