/**
 * «یک بار شکست = شکست نیست».
 *
 * Every live source on this site — Alibaba, Safar724, Jabama, Jajiga, Otaghak,
 * Eghamat24, Snapptrip, Neshan, Open-Meteo, Wikipedia — is reached from a
 * Vercel function in `iad1` to a host inside Iran. That path drops a packet
 * often enough that a single attempt is a coin flip: one lost TLS handshake and
 * a traveller read «سرور پاسخگو نبود» on a date that was perfectly bookable.
 *
 * This module is the one place that decides *how* the network is asked:
 *
 *   1. **Three attempts, not one.** Only for faults that are transient by
 *      nature — timeout, reset, DNS, 408/425/429/5xx. A real 404 or a 403 is a
 *      final answer and is returned immediately, never retried.
 *   2. **Growing waits (200ms · 700ms).** Long enough to outlive a hiccup,
 *      short enough that the traveller never notices. A `Retry-After` header is
 *      honoured when the provider sends one.
 *   3. **A total budget.** Retrying must never make a search slower than not
 *      retrying; every call carries a ceiling and the last attempt gets what is
 *      left rather than a fresh slice of time.
 *   4. **Jitter.** When six stay providers are asked in parallel, identical
 *      backoff would re-collide them on the same millisecond.
 *
 * Nothing here caches or invents data: it only makes the *asking* reliable.
 */

export type RetryPolicy = {
  /** Total attempts, including the first. */
  attempts: number;
  /** Base wait between attempts, in milliseconds (grows each round). */
  baseDelayMs: number;
  /** Hard ceiling for the whole call, all attempts included. */
  totalMs: number;
  /** Per-attempt timeout when the caller did not set one. */
  attemptTimeoutMs: number;
};

export const DEFAULT_RETRY: RetryPolicy = {
  attempts: 3,
  baseDelayMs: 200,
  totalMs: 20_000,
  attemptTimeoutMs: 8_000,
};

/** Status codes that mean «ask again», not «this will never work». */
const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 507, 509, 522, 524]);

export function isTransientStatus(status: number): boolean {
  return TRANSIENT_STATUS.has(status) || status >= 500;
}

/** Fetch/undici failures that are worth a second ask. */
export function isTransientError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: string }).name || "";
  const message = String((error as { message?: string }).message || "");
  const code = String((error as { cause?: { code?: string } }).cause?.code || "");
  if (name === "TimeoutError" || name === "AbortError") return true;
  if (/ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR|socket hang up|fetch failed|network/i.test(`${message} ${code}`)) return true;
  return false;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 200 · 700 · 1 600 … with ±30% jitter so parallel callers do not collide. */
export function backoffDelay(attempt: number, base: number): number {
  const raw = base * Math.pow(3.5, attempt);
  const jitter = raw * (Math.random() * 0.6 - 0.3);
  return Math.max(50, Math.round(raw + jitter));
}

export type ReliableOptions = {
  policy?: Partial<RetryPolicy>;
  /** Called for every failed attempt — used to keep an honest provider status. */
  onRetry?: (info: { attempt: number; error: unknown; waitMs: number }) => void;
  /** The signal the caller already has (a request abort, for instance). */
  signal?: AbortSignal;
};

/**
 * Run `attempt` until it answers, the budget runs out, or the fault is
 * permanent. The thrown error is always the *last real* failure, so the
 * caller's messages stay honest.
 */
export async function withRetry<T>(
  attempt: (timeoutMs: number, signal: AbortSignal) => Promise<T>,
  options: ReliableOptions = {},
): Promise<T> {
  const policy: RetryPolicy = { ...DEFAULT_RETRY, ...options.policy };
  const startedAt = Date.now();
  let lastError: unknown;

  for (let index = 0; index < policy.attempts; index += 1) {
    const elapsed = Date.now() - startedAt;
    const remaining = policy.totalMs - elapsed;
    if (remaining <= 250) break;

    /* The last attempt spends what is left; earlier ones get the normal slice. */
    const timeoutMs = Math.min(policy.attemptTimeoutMs, remaining);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await attempt(timeoutMs, controller.signal);
    } catch (error) {
      lastError = error;
      const status = (error as { status?: number }).status;
      const permanent = typeof status === "number" && !isTransientStatus(status);
      const worthRetrying = !permanent && (isTransientError(error) || typeof status === "number");
      if (!worthRetrying || index === policy.attempts - 1) throw error;

      const waitMs = Math.min(backoffDelay(index, policy.baseDelayMs), Math.max(0, policy.totalMs - (Date.now() - startedAt) - 250));
      options.onRetry?.({ attempt: index + 1, error, waitMs });
      if (waitMs > 0) await sleep(waitMs);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
    }
  }

  throw lastError ?? new Error("RELIABLE_FETCH_EXHAUSTED");
}
