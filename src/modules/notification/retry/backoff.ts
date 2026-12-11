export function computeBackoffDelayMs(opts: {
  attempt: number;
  baseMs: number;
  maxMs: number;
  factor: number;
}): number {
  const exp = opts.baseMs * Math.pow(opts.factor, Math.max(0, opts.attempt));
  const jitter = Math.floor(Math.random() * Math.min(exp, 1000));
  return Math.min(opts.maxMs, Math.floor(exp + jitter));
}
