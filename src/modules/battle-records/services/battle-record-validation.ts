import type {
  BattleRecordCreateInput,
  BattleRecordFilters,
  BattleRecordGrowthTowerInput,
  BattleRecordHeroTowerInput,
  BattleRecordResult,
  TowerDataStatus,
} from '../types/battle-record.js';
import {
  BattleRecordServiceError,
  type BattleRecordServiceErrorCode,
} from '../types/battle-record-service-error.js';

const RESULTS = new Set<BattleRecordResult>([
  'success',
  'failure',
  'unfinished',
]);
const TOWER_STATUSES = new Set<TowerDataStatus>([
  'not_recorded',
  'recorded',
]);
const DELETION_SCOPES = new Set(['active', 'withDeleted', 'deletedOnly']);
const SORT_FIELDS = new Set([
  'playedAt',
  'createdAt',
  'updatedAt',
  'difficulty',
  'result',
]);
const SORT_DIRECTIONS = new Set(['asc', 'desc']);

function fail(
  code: BattleRecordServiceErrorCode,
  userMessage: string,
  field?: string,
): never {
  throw new BattleRecordServiceError({
    code,
    userMessage,
    context: field === undefined ? {} : { field },
  });
}

function isFiniteInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function validateNullableNumber(
  value: unknown,
  options: {
    code: BattleRecordServiceErrorCode;
    field: string;
    integer: boolean;
    minimum: number;
  },
): asserts value is number | null {
  if (value === null) {
    return;
  }
  const validNumber = typeof value === 'number' && Number.isFinite(value);
  if (
    !validNumber ||
    (options.integer && !Number.isInteger(value)) ||
    (validNumber && value < options.minimum)
  ) {
    fail(options.code, `${options.field}格式不正确。`, options.field);
  }
}

function validateTowerNumbers(
  tower: BattleRecordGrowthTowerInput | BattleRecordHeroTowerInput,
): void {
  validateNullableNumber(tower.finalLevel, {
    code: 'INVALID_FINAL_LEVEL',
    field: 'finalLevel',
    integer: true,
    minimum: 1,
  });
  validateNullableNumber(tower.totalDamage, {
    code: 'INVALID_TOTAL_DAMAGE',
    field: 'totalDamage',
    integer: false,
    minimum: 0,
  });
  validateNullableNumber(tower.kills, {
    code: 'INVALID_KILLS',
    field: 'kills',
    integer: true,
    minimum: 0,
  });
  validateNullableNumber(tower.investment, {
    code: 'INVALID_INVESTMENT',
    field: 'investment',
    integer: false,
    minimum: 0,
  });
}

function validateDuplicates(
  ids: string[],
  code: 'DUPLICATE_GROWTH_TOWER' | 'DUPLICATE_HERO_TOWER',
): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      fail(code, '同一局内不能重复选择同一座塔。', 'towerId');
    }
    seen.add(id);
  }
}

export class BattleRecordValidator {
  validateCreateInput(input: BattleRecordCreateInput): BattleRecordCreateInput {
    const difficulty = input.difficulty.trim();
    if (difficulty.length === 0) {
      fail('INVALID_DIFFICULTY', '难度不能为空。', 'difficulty');
    }
    if (!RESULTS.has(input.result)) {
      fail('INVALID_RESULT', '对局结果无效。', 'result');
    }
    if (!TOWER_STATUSES.has(input.towerDataStatus)) {
      fail('INVALID_TOWER_DATA_STATUS', '塔数据状态无效。', 'towerDataStatus');
    }
    validateNullableNumber(input.playerCount, {
      code: 'INVALID_PLAYER_COUNT',
      field: 'playerCount',
      integer: true,
      minimum: 1,
    });
    validateNullableNumber(input.durationSeconds, {
      code: 'INVALID_DURATION',
      field: 'durationSeconds',
      integer: true,
      minimum: 0,
    });
    if (
      input.towerDataStatus === 'not_recorded' &&
      (input.growthTowers.length > 0 || input.heroTowers.length > 0)
    ) {
      fail(
        'TOWER_DETAILS_NOT_ALLOWED_WHEN_NOT_RECORDED',
        '未记录塔数据时不能保存塔明细。',
        'towerDataStatus',
      );
    }

    validateDuplicates(
      input.growthTowers.map((tower) => tower.growthTowerId),
      'DUPLICATE_GROWTH_TOWER',
    );
    validateDuplicates(
      input.heroTowers.map((tower) => tower.heroTowerId),
      'DUPLICATE_HERO_TOWER',
    );
    input.growthTowers.forEach(validateTowerNumbers);
    input.heroTowers.forEach(validateTowerNumbers);

    return {
      ...input,
      difficulty,
      growthTowers: input.growthTowers.map((tower) => ({ ...tower })),
      heroTowers: input.heroTowers.map((tower) => ({ ...tower })),
    };
  }

  validateFilters(filters: BattleRecordFilters): BattleRecordFilters {
    if (filters.page !== undefined && (!isFiniteInteger(filters.page) || filters.page < 1)) {
      fail('VALIDATION_FAILED', '页码必须是正整数。', 'page');
    }
    if (
      filters.pageSize !== undefined &&
      (!isFiniteInteger(filters.pageSize) || filters.pageSize < 1)
    ) {
      fail('VALIDATION_FAILED', '每页数量必须是正整数。', 'pageSize');
    }
    if (filters.result !== undefined && !RESULTS.has(filters.result)) {
      fail('INVALID_RESULT', '对局结果筛选无效。', 'result');
    }
    if (
      filters.towerDataStatus !== undefined &&
      !TOWER_STATUSES.has(filters.towerDataStatus)
    ) {
      fail('INVALID_TOWER_DATA_STATUS', '塔数据状态筛选无效。', 'towerDataStatus');
    }
    if (
      filters.deletionScope !== undefined &&
      !DELETION_SCOPES.has(filters.deletionScope)
    ) {
      fail('VALIDATION_FAILED', '删除状态筛选无效。', 'deletionScope');
    }
    if (
      filters.sort !== undefined &&
      (!SORT_FIELDS.has(filters.sort.field) ||
        !SORT_DIRECTIONS.has(filters.sort.direction))
    ) {
      fail('VALIDATION_FAILED', '排序条件无效。', 'sort');
    }
    if (
      filters.dateFrom !== undefined &&
      filters.dateTo !== undefined &&
      filters.dateFrom > filters.dateTo
    ) {
      fail('VALIDATION_FAILED', '开始日期不能晚于结束日期。', 'dateFrom');
    }
    const difficulty = filters.difficulty?.trim();
    if (filters.difficulty !== undefined && difficulty?.length === 0) {
      fail('INVALID_DIFFICULTY', '难度筛选不能为空。', 'difficulty');
    }
    return { ...filters, difficulty };
  }
}

export function isWinRateEligible(result: BattleRecordResult): boolean {
  return result === 'success' || result === 'failure';
}
