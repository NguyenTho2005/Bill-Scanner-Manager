export type FailureCode =
  | 'DATABASE_ERROR'
  | 'STORAGE_ERROR'
  | 'SECURITY_ERROR'
  | 'VALIDATION_ERROR'
  | 'CAMERA_ERROR'
  | 'AI_INFERENCE_ERROR'
  | 'NATIVE_MODULE_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'AUTH_ERROR'
  | 'NOT_FOUND'
  | 'SYNC_CONFLICT'
  | 'UNKNOWN_ERROR';

// Lớp lỗi chuẩn hóa cho toàn bộ ứng dụng kèm mã lỗi và cờ cho phép thử lại
export class AppFailure extends Error {
  public readonly code: FailureCode;
  public readonly retryable: boolean;
  public override readonly cause?: unknown;

  constructor(
    code: FailureCode,
    message: string,
    options?: { retryable?: boolean; cause?: unknown },
  ) {
    super(message);
    this.name = 'AppFailure';
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.cause = options?.cause;
  }
}

// Chuyển đổi exception bất kỳ sang AppFailure thống nhất
export function toAppFailure(error: unknown, fallbackMessage = 'Đã xảy ra lỗi'): AppFailure {
  if (error instanceof AppFailure) {
    return error;
  }
  if (error instanceof Error) {
    return new AppFailure('UNKNOWN_ERROR', error.message || fallbackMessage, { cause: error });
  }
  return new AppFailure('UNKNOWN_ERROR', fallbackMessage, { cause: error });
}
