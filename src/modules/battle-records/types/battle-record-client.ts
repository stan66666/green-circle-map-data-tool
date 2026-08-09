export type SafeIpcContext = Readonly<
  Record<string, string | number | boolean | null>
>;

export interface SafeIpcError {
  code: string;
  message: string;
  retryable: boolean;
  safeContext: SafeIpcContext;
}

export type SafeIpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: SafeIpcError };

export class BattleRecordClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly safeContext: SafeIpcContext;

  constructor(error: SafeIpcError) {
    super(error.message);
    this.name = 'BattleRecordClientError';
    this.code = error.code;
    this.retryable = error.retryable;
    this.safeContext = error.safeContext;
  }
}
