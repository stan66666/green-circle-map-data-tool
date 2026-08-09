export type BattleRecordServiceErrorCode =
  | 'BATTLE_RECORD_NOT_FOUND'
  | 'BATTLE_RECORD_ALREADY_DELETED'
  | 'MAP_NOT_FOUND'
  | 'MAP_ARCHIVED'
  | 'GROWTH_TOWER_NOT_FOUND'
  | 'GROWTH_TOWER_DELETED'
  | 'HERO_TOWER_NOT_FOUND'
  | 'HERO_TOWER_DELETED'
  | 'GROWTH_TOWER_MAP_MISMATCH'
  | 'HERO_TOWER_MAP_MISMATCH'
  | 'DUPLICATE_GROWTH_TOWER'
  | 'DUPLICATE_HERO_TOWER'
  | 'INVALID_DIFFICULTY'
  | 'INVALID_RESULT'
  | 'INVALID_TOWER_DATA_STATUS'
  | 'TOWER_DETAILS_NOT_ALLOWED_WHEN_NOT_RECORDED'
  | 'INVALID_PLAYER_COUNT'
  | 'INVALID_DURATION'
  | 'INVALID_FINAL_LEVEL'
  | 'INVALID_TOTAL_DAMAGE'
  | 'INVALID_KILLS'
  | 'INVALID_INVESTMENT'
  | 'MAP_CHANGE_CONFIRMATION_REQUIRED'
  | 'CONCURRENT_UPDATE_CONFLICT'
  | 'SNAPSHOT_CREATION_FAILED'
  | 'TRANSACTION_FAILED'
  | 'VALIDATION_FAILED';

export type BattleRecordServiceErrorContext = Readonly<
  Record<string, string | number | boolean | null | undefined>
>;

export class BattleRecordServiceError extends Error {
  readonly code: BattleRecordServiceErrorCode;
  readonly userMessage: string;
  readonly context: BattleRecordServiceErrorContext;
  readonly retryable: boolean;
  override readonly cause: unknown;

  constructor(options: {
    code: BattleRecordServiceErrorCode;
    userMessage: string;
    context?: BattleRecordServiceErrorContext;
    retryable?: boolean;
    cause?: unknown;
  }) {
    super(options.userMessage);
    this.name = 'BattleRecordServiceError';
    this.code = options.code;
    this.userMessage = options.userMessage;
    this.context = options.context ?? {};
    this.retryable = options.retryable ?? false;
    this.cause = options.cause;
  }
}
