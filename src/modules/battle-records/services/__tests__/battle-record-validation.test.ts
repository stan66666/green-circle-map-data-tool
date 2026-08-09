import type {
  BattleRecordCreateInput,
  BattleRecordGrowthTowerInput,
} from '../../types/battle-record.js';
import { BattleRecordServiceError } from '../../types/battle-record-service-error.js';
import type { BattleRecordServiceErrorCode } from '../../types/battle-record-service-error.js';
import {
  BattleRecordValidator,
  isWinRateEligible,
} from '../battle-record-validation.js';

const validator = new BattleRecordValidator();

function createInput(
  overrides: Partial<BattleRecordCreateInput> = {},
): BattleRecordCreateInput {
  return {
    mapId: 'map-1',
    playedAt: '2026-07-13T01:00:00.000Z',
    playerCount: null,
    difficulty: 'unknown',
    durationSeconds: null,
    result: 'success',
    towerDataStatus: 'not_recorded',
    notes: '',
    growthTowers: [],
    heroTowers: [],
    ...overrides,
  };
}

function growthInput(
  overrides: Partial<BattleRecordGrowthTowerInput> = {},
): BattleRecordGrowthTowerInput {
  return {
    growthTowerId: 'growth-1',
    finalLevel: null,
    totalDamage: null,
    kills: null,
    investment: null,
    extraData: {},
    ...overrides,
  };
}

function expectCode(
  operation: () => unknown,
  code: BattleRecordServiceErrorCode,
): void {
  expect(operation).toThrowError(
    expect.objectContaining<Partial<BattleRecordServiceError>>({ code }),
  );
}

describe('BattleRecordValidator', () => {
  it('trim 难度并允许 unknown、NULL 和明确的 0', () => {
    const validated = validator.validateCreateInput(
      createInput({
        difficulty: '  unknown  ',
        playerCount: null,
        durationSeconds: 0,
        towerDataStatus: 'recorded',
        growthTowers: [
          growthInput({ finalLevel: 1, totalDamage: 0, kills: 0, investment: 0 }),
        ],
      }),
    );

    expect(validated.difficulty).toBe('unknown');
    expect(validated.playerCount).toBeNull();
    expect(validated.durationSeconds).toBe(0);
    expect(validated.growthTowers[0]).toMatchObject({
      totalDamage: 0,
      kills: 0,
      investment: 0,
    });
  });

  it.each(['', '   '])('拒绝空难度 %j', (difficulty) => {
    expectCode(
      () => validator.validateCreateInput(createInput({ difficulty })),
      'INVALID_DIFFICULTY',
    );
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '拒绝非法玩家人数 %s',
    (playerCount) => {
      expectCode(
        () => validator.validateCreateInput(createInput({ playerCount })),
        'INVALID_PLAYER_COUNT',
      );
    },
  );

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '拒绝非法时长 %s',
    (durationSeconds) => {
      expectCode(
        () => validator.validateCreateInput(createInput({ durationSeconds })),
        'INVALID_DURATION',
      );
    },
  );

  it('拒绝把空字符串当成数字 0', () => {
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({ playerCount: '' as unknown as number }),
        ),
      'INVALID_PLAYER_COUNT',
    );
  });

  it.each([
    ['finalLevel', 0, 'INVALID_FINAL_LEVEL'],
    ['finalLevel', 1.5, 'INVALID_FINAL_LEVEL'],
    ['totalDamage', -1, 'INVALID_TOTAL_DAMAGE'],
    ['totalDamage', Number.NaN, 'INVALID_TOTAL_DAMAGE'],
    ['kills', -1, 'INVALID_KILLS'],
    ['kills', 1.5, 'INVALID_KILLS'],
    ['investment', -1, 'INVALID_INVESTMENT'],
    ['investment', Number.POSITIVE_INFINITY, 'INVALID_INVESTMENT'],
  ] as const)('拒绝非法塔数值 %s=%s', (field, value, code) => {
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({
            towerDataStatus: 'recorded',
            growthTowers: [growthInput({ [field]: value })],
          }),
        ),
      code,
    );
  });

  it('not_recorded 携带任何塔明细时拒绝', () => {
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({ growthTowers: [growthInput()] }),
        ),
      'TOWER_DETAILS_NOT_ALLOWED_WHEN_NOT_RECORDED',
    );
  });

  it('同类塔 ID 重复时拒绝，不自动合并', () => {
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({
            towerDataStatus: 'recorded',
            growthTowers: [growthInput(), growthInput()],
          }),
        ),
      'DUPLICATE_GROWTH_TOWER',
    );
  });

  it('英雄塔重复同样拒绝，但成长塔和英雄塔 ID 互不冲突', () => {
    const hero = {
      heroTowerId: 'shared-id',
      finalLevel: null,
      totalDamage: null,
      kills: null,
      investment: null,
      extraData: {},
    };
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({
            towerDataStatus: 'recorded',
            heroTowers: [hero, { ...hero }],
          }),
        ),
      'DUPLICATE_HERO_TOWER',
    );
    expect(() =>
      validator.validateCreateInput(
        createInput({
          towerDataStatus: 'recorded',
          growthTowers: [growthInput({ growthTowerId: 'shared-id' })],
          heroTowers: [hero],
        }),
      ),
    ).not.toThrow();
  });

  it('正整数人数和真实难度文本通过并统一 trim', () => {
    const validated = validator.validateCreateInput(
      createInput({ playerCount: 6, difficulty: '  困难  ' }),
    );
    expect(validated.playerCount).toBe(6);
    expect(validated.difficulty).toBe('困难');
  });

  it('运行时非法枚举不能绕过联合类型', () => {
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({ result: 'draw' as unknown as 'success' }),
        ),
      'INVALID_RESULT',
    );
    expectCode(
      () =>
        validator.validateCreateInput(
          createInput({ towerDataStatus: 'partial' as unknown as 'recorded' }),
        ),
      'INVALID_TOWER_DATA_STATUS',
    );
  });

  it('列表筛选拒绝非法页码、排序、枚举和反向日期范围', () => {
    expectCode(() => validator.validateFilters({ page: 0 }), 'VALIDATION_FAILED');
    expectCode(
      () =>
        validator.validateFilters({
          sort: { field: 'unsafe' as unknown as 'playedAt', direction: 'asc' },
        }),
      'VALIDATION_FAILED',
    );
    expectCode(
      () =>
        validator.validateFilters({
          dateFrom: '2026-07-14T00:00:00.000Z',
          dateTo: '2026-07-13T00:00:00.000Z',
        }),
      'VALIDATION_FAILED',
    );
  });

  it('胜率资格只包含成功和失败', () => {
    expect(isWinRateEligible('success')).toBe(true);
    expect(isWinRateEligible('failure')).toBe(true);
    expect(isWinRateEligible('unfinished')).toBe(false);
  });
});
