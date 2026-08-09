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
