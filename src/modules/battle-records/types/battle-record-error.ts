export type BattleRecordRepositoryErrorCode =
  | 'RECORD_NOT_FOUND'
  | 'DUPLICATE_GROWTH_TOWER_DETAIL'
  | 'DUPLICATE_HERO_TOWER_DETAIL'
  | 'FOREIGN_KEY_VIOLATION'
  | 'CONSTRAINT_VIOLATION'
  | 'ALREADY_DELETED'
  | 'CONCURRENT_UPDATE_CONFLICT'
  | 'DATABASE_OPERATION_FAILED';

export type RepositoryErrorContext = Readonly<
  Record<string, string | number | boolean | null | undefined>
>;

export type BattleRecordValidationErrorCode =
  | 'BATTLE_NOT_FOUND'
  | 'BATTLE_ALREADY_DELETED'
  | 'BATTLE_CONCURRENT_UPDATE'
  | 'MAP_NOT_FOUND'
  | 'MAP_ARCHIVED'
  | 'MAP_CHANGE_CONFIRMATION_REQUIRED'
  | 'GROWTH_TOWER_NOT_FOUND'
  | 'HERO_TOWER_NOT_FOUND'
  | 'TOWER_DELETED'
  | 'TOWER_MAP_MISMATCH'
  | 'DUPLICATE_GROWTH_TOWER'
  | 'DUPLICATE_HERO_TOWER'
  | 'INVALID_DIFFICULTY'
  | 'INVALID_RESULT'
  | 'INVALID_TOWER_DATA_STATUS'
  | 'INVALID_NUMBER'
  | 'TOWER_DATA_STATUS_CONFLICT'
  | 'SNAPSHOT_WRITE_FAILED'
  | 'TRANSACTION_FAILED';

export class BattleRecordRepositoryError extends Error {
  readonly code: BattleRecordRepositoryErrorCode;
  readonly operation: string;
  readonly context: RepositoryErrorContext;
  override readonly cause: unknown;

  constructor(options: {
    code: BattleRecordRepositoryErrorCode;
    operation: string;
    context?: RepositoryErrorContext;
    cause?: unknown;
  }) {
    super(options.code);
    this.name = 'BattleRecordRepositoryError';
    this.code = options.code;
    this.operation = options.operation;
    this.context = options.context ?? {};
    this.cause = options.cause;
  }
}

export class BattleRecordValidationError extends Error {
  constructor(
    readonly code: BattleRecordValidationErrorCode,
    readonly field?: string,
    readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(code);
    this.name = 'BattleRecordValidationError';
  }
}
