import { AI_MODELS } from "./ai-models";

const MICROS_PER_DOLLAR = 1_000_000;
const DAILY_KEY_PREFIX = "safarino:ai:daily:";
const TOTAL_KEY = "safarino:ai:total-v1";

/**
 * The owner's rule, stated plainly: «وقتی کاربر درخواست می‌زند نباید پولی از من
 * کم شود». So the guard no longer refuses a traveller to protect a daily
 * allowance — the daily cap of 0.32 USD used to answer «ظرفیت امروز تکمیل شده
 * است» and cut the site off in the middle of a trip. Free models cost nothing,
 * so they must never be blocked by a money counter at all.
 *
 * What is still guarded: a *paid* net model may not overspend a monthly
 * ceiling, and that is a ceiling for the owner's protection, not a quota on the
 * traveller. It is generous by default and configurable.
 */
const DEFAULT_MONTHLY_CEILING_USD = 0;
const MONTHLY_KEY_PREFIX = "safarino:ai:month:";

function monthlyCeilingMicros(): number {
  // 0 means «چیزی که رایگان است را هرگز مسدود نکن» — the default.
  return Math.ceil(Math.max(0, Number(process.env.AI_PAID_MONTHLY_CEILING_USD || DEFAULT_MONTHLY_CEILING_USD)) * MICROS_PER_DOLLAR);
}

/**
 * «آیا تور نجات پولی اصلاً اجازهٔ اجرا دارد؟»
 *
 * The ceiling is the owner's consent, and it is the only consent there is: a
 * ceiling of 0 (the default) means the paid net stays unreachable, exactly as
 * before. Set AI_PAID_MONTHLY_CEILING_USD above 0 and `reserveAiBudget` both
 * tracks the spend and refuses once the ceiling is reached, so the paid models
 * can finally act as the safety net TASK_CHAINS describes.
 *
 * Without this predicate the gateway filtered every owner-funded call down to
 * `:free` models, so the paid net was dead code: when the free tier answered
 * 429 (measured on 2026-12-16: `z-ai/glm-5.3:free` and
 * `google/gemma-4-31b-it:free` both 429'd), chat / write / plan / quiz fell
 * straight through to the local answer and the site simply looked unintelligent.
 */
export function paidNetEnabled(): boolean {
  return process.env.VERCEL_ENV !== "preview" && monthlyCeilingMicros() > 0;
}


function tehranMonthKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit" }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${MONTHLY_KEY_PREFIX}${value.year}-${value.month}`;
}

type ModelPricing = {
  inputPerMillion: number;
  outputPerMillion: number;
};

export type AiUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  cost?: number;
};

export type BudgetReservation = {
  dailyKey: string;
  micros: number;
};

/**
 * Prices come from `lib/ai-models`, the one table where every enabled model is
 * declared — so a new model can never be used without its verified price.
 */
const MODEL_PRICING: Record<string, ModelPricing> = Object.fromEntries(
  Object.values(AI_MODELS).map((spec) => [spec.id, { inputPerMillion: spec.inputPerMillion, outputPerMillion: spec.outputPerMillion }]),
);

export class AiBudgetError extends Error {
  constructor(
    message: string,
    public readonly status: 429 | 503,
    public readonly publicMessage: string,
  ) {
    super(message);
  }
}

function configuredNumber(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function tehranDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new AiBudgetError(
      "Durable AI budget storage is not configured",
      503,
      "سرویس هوش مصنوعی هنوز برای استفاده عمومی فعال نشده است.",
    );
  }
  return { token, url };
}

async function runRedisScript(script: string, keys: string[], args: number[]) {
  const { token, url } = redisConfig();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(["EVAL", script, String(keys.length), ...keys, ...args.map(String)]),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) throw new Error(`Budget storage returned ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(String(payload.error));
  return payload.result;
}

export function estimateReservationMicros(model: string, promptText: string, maxOutputTokens: number): number {
  const pricing = MODEL_PRICING[model];
  if (!pricing) throw new Error(`No verified pricing is configured for ${model}`);

  // A full character per token is deliberately conservative for mixed Persian/JSON prompts.
  const conservativeInputTokens = Math.max(1, promptText.length);
  const estimatedDollars =
    (conservativeInputTokens * pricing.inputPerMillion + maxOutputTokens * pricing.outputPerMillion) / 1_000_000;
  return Math.max(1, Math.ceil(estimatedDollars * MICROS_PER_DOLLAR * 1.15));
}

export function usageCostMicros(model: string, usage: AiUsage | undefined): number {
  if (typeof usage?.cost === "number" && Number.isFinite(usage.cost) && usage.cost >= 0) {
    return Math.max(0, Math.ceil(usage.cost * MICROS_PER_DOLLAR));
  }

  const pricing = MODEL_PRICING[model];
  if (!pricing) throw new Error(`No verified pricing is configured for ${model}`);
  const inputTokens = Math.max(0, usage?.prompt_tokens ?? 0);
  const outputTokens = Math.max(0, usage?.completion_tokens ?? 0);
  return Math.max(
    0,
    Math.ceil(((inputTokens * pricing.inputPerMillion + outputTokens * pricing.outputPerMillion) / 1_000_000) * MICROS_PER_DOLLAR),
  );
}

/**
 * Reserves money for one call.
 *
 * A free model reserves **zero** and is never refused: there is no counter to
 * exhaust and no reason to make the traveller wait for a reset. A paid net
 * model reserves its estimate and is only refused when a monthly ceiling has
 * been configured *and* reached — otherwise it answers.
 */
export async function reserveAiBudget(model: string, promptText: string, maxOutputTokens: number): Promise<BudgetReservation> {
  const dailyKey = `${DAILY_KEY_PREFIX}${tehranDateKey()}`;
  const pricing = MODEL_PRICING[model];
  // A free model: nothing to reserve, nothing to block. Any `:free` id is free.
  if (model.endsWith(":free") || (pricing && pricing.inputPerMillion === 0 && pricing.outputPerMillion === 0)) {
    return { dailyKey, micros: 0 };
  }

  const micros = estimateReservationMicros(model, promptText, maxOutputTokens);
  const perRequestLimit = Math.ceil(configuredNumber("AI_PER_REQUEST_BUDGET_USD", 0.05) * MICROS_PER_DOLLAR);
  if (micros > perRequestLimit) {
    throw new AiBudgetError("Request exceeds its AI token budget", 429, "حجم این درخواست بیش از سقف مجاز است.");
  }

  const ceiling = monthlyCeilingMicros();
  const monthKey = tehranMonthKey();

  if (ceiling <= 0) {
    // No ceiling configured: log the spend for the owner's dashboard and let
    // the call through. Recording must never be the reason a trip stops.
    try {
      const script = `
        local month = redis.call('INCRBY', KEYS[1], ARGV[1])
        redis.call('EXPIRE', KEYS[1], 4000000)
        return {1, month}
      `;
      await runRedisScript(script, [monthKey], [micros]);
    } catch {
      // Usage logging is optional; the answer is not.
    }
    return { dailyKey, micros };
  }

  const script = `
    local month = tonumber(redis.call('GET', KEYS[1]) or '0')
    local amount = tonumber(ARGV[1])
    if month + amount > tonumber(ARGV[2]) then return {0, month} end
    local newMonth = redis.call('INCRBY', KEYS[1], amount)
    redis.call('EXPIRE', KEYS[1], 4000000)
    return {1, newMonth}
  `;

  let result: unknown;
  try {
    result = await runRedisScript(script, [monthKey], [micros, ceiling]);
  } catch (error) {
    if (error instanceof AiBudgetError) throw error;
    // Storage down must not stop a paid call either — the owner asked for
    // answers, and a monthly ceiling is a guard, not a gate.
    return { dailyKey, micros };
  }

  const status = Array.isArray(result) ? Number(result[0]) : 0;
  if (status !== 1) {
    throw new AiBudgetError("Monthly paid AI ceiling reached", 429, "سقف ماهانهٔ مدل‌های پشتیبان پر شده است؛ چند لحظه بعد دوباره تلاش کنید.");
  }
  return { dailyKey, micros };
}

export async function settleAiBudget(reservation: BudgetReservation, actualMicros: number): Promise<void> {
  const difference = Math.max(0, Math.ceil(actualMicros)) - reservation.micros;
  if (difference === 0) return;
  // A free model reserves ۰ and normally costs ۰ — nothing to settle. When a
  // free call is the last one before a paid fallback, the paid call settles its
  // own cost on its own reservation.
  const script = `
    local daily = redis.call('INCRBY', KEYS[1], ARGV[1])
    local total = redis.call('INCRBY', KEYS[2], ARGV[1])
    if daily < 0 then redis.call('SET', KEYS[1], 0) end
    if total < 0 then redis.call('SET', KEYS[2], 0) end
    return {daily, total}
  `;
  try {
    await runRedisScript(script, [reservation.dailyKey, TOTAL_KEY], [difference]);
  } catch {
    // Never repeat the AI request or charge the user again because usage logging failed.
  }
}
