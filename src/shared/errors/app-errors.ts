export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(
    message: string,
    opts: { code: string; statusCode?: number; isOperational?: boolean; details?: unknown; cause?: unknown },
  ) {
    super(message, { cause: opts.cause });
    this.name = this.constructor.name;
    this.code = opts.code;
    this.statusCode = opts.statusCode ?? 500;
    this.isOperational = opts.isOperational ?? true;
    this.details = opts.details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, { code: "VALIDATION_ERROR", statusCode: 400, details });
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, { code: "NOT_FOUND", statusCode: 404 });
  }
}

export class TransientProviderError extends AppError {
  public readonly provider: string;
  constructor(message: string, provider: string, details?: unknown, cause?: unknown) {
    super(message, { code: "TRANSIENT_PROVIDER_ERROR", statusCode: 502, details, cause });
    this.provider = provider;
  }
}

export class PermanentProviderError extends AppError {
  public readonly provider: string;
  constructor(message: string, provider: string, details?: unknown, cause?: unknown) {
    super(message, { code: "PERMANENT_PROVIDER_ERROR", statusCode: 422, details, cause });
    this.provider = provider;
  }
}

export class RateLimitExceededError extends AppError {
  public readonly scope: string;
  public readonly retryAfterMs: number;
  constructor(scope: string, retryAfterMs: number) {
    super(`Rate limit exceeded: ${scope}`, {
      code: "RATE_LIMIT_EXCEEDED",
      statusCode: 429,
      details: { scope, retryAfterMs },
    });
    this.scope = scope;
    this.retryAfterMs = retryAfterMs;
  }
}

export function isTransientError(err: unknown): boolean {
  if (err instanceof TransientProviderError) return true;
  if (err instanceof RateLimitExceededError) return true;
  if (err instanceof AppError) return false;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return [
      "econnreset",
      "econnrefused",
      "etimedout",
      "timeout",
      "temporar",
      "unavailable",
      "eai_again",
      "socket hang up",
      "network",
    ].some((p) => msg.includes(p));
  }
  return false;
}
