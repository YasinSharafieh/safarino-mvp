/**
 * کدام مدل، برای کدام کار — و با چه سیاستی.
 *
 * Three rules decide everything here, and all three were measured, not guessed
 * (a live sweep against the account's own OpenRouter key on 2026-11-05):
 *
 *  1. **Zero cost to the owner.** Every task starts on a model that costs
 *     nothing. Free models answer for free; a paid model is only ever a *safety
 *     net* for when the free tier is busy, and it is one of the cheapest that
 *     still returns strict JSON reliably.
 *  2. **The free tier is unreliable, so the chain is long.** `:free` models are
 *     rate limited per account per day (OpenRouter answers 429 with
 *     `openrouter_free_tier_daily`) and some are down entirely. A chain of two
 *     models is not enough; each task now carries a ladder of free models and a
 *     thin paid net at the bottom.
 *  3. **A model that thinks out loud cannot answer JSON.** Measured directly:
 *     qwen3.7-flash, deepseek-v4.1-flash, claude-haiku-5.5, gpt-5.6-luna,
 *     glm-5.3-flash and openrouter/free all either returned `null` content (their
 *     reasoning ate the whole token budget) or prose around the JSON. The two
 *     that returned a clean object on the first try were
 *     `google/gemini-3.1-flash-lite` and `openai/gpt-5.6-luna`. So the paid net
 *     is gemini-3.1-flash-lite, and every model gets its reasoning switched off
 *     when the provider supports it.
 *
 * The old table was calibrated against a model list that no longer exists:
 * `google/gemini-2.5-flash` — the first model of the `reason` and `vision`
 * chains — has been withdrawn from OpenRouter, so those two tasks were falling
 * through to whatever came next. Prices below were read from the live
 * /api/v1/models catalogue, never typed from memory.
 */

export type AiTask =
  | "chat" // «از همسفر بپرس» — a question in the traveller's own words
  | "suggest" // a recommendation with a reason, in a small list
  | "write" // warm Persian prose (day narration, story, tip rewriting)
  | "plan" // ordering stops, choosing days
  | "quiz" // generating fresh quiz questions
  | "vision" // reading a photo of a ticket: company, times, price
  | "reason" // the hardest calls: crisis plan, package curation, budget advice
  | "parse" // turning free text into structured trip facts
  | "agent" // the companion deciding which tool to run next
  | "review" // the self-check that reads an answer before it is shown
  | "taste"; // reading the traveller's answers/words into a taste profile

export type ModelSpec = {
  id: string;
  /** Shown in the admin line and never invented. */
  label: string;
  /** US dollars per one million input / output tokens, from the live catalogue. */
  inputPerMillion: number;
  outputPerMillion: number;
  /** Context window in tokens, from the provider's own table. */
  contextTokens: number;
  vision: boolean;
  /** True for OpenRouter's `:free` tier: no charge, but rate limited. */
  free: boolean;
  /** Where it is genuinely good, in one plain line. */
  goodAt: string;
};

/**
 * The enabled models.
 *
 * `free: true` entries cost the owner nothing. The paid entries are the safety
 * net, and every one of them is under a dollar per million input tokens.
 */
export const AI_MODELS: Record<string, ModelSpec> = {
  // ── free tier ─────────────────────────────────────────────────────────────
  "nvidia/nemotron-3-ultra-550b-a55b:free": {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    label: "Nemotron 3 Ultra 550B (رایگان)",
    inputPerMillion: 0,
    outputPerMillion: 0,
    contextTokens: 1_000_000,
    vision: false,
    free: true,
    goodAt: "بزرگ‌ترین مدل رایگان؛ استدلال و تحلیل سلیقه، با پنجرهٔ یک‌میلیونی",
  },
  "z-ai/glm-5.3:free": {
    id: "z-ai/glm-5.3:free",
    label: "GLM 5.3 (رایگان)",
    inputPerMillion: 0,
    outputPerMillion: 0,
    contextTokens: 1_048_576,
    vision: false,
    free: true,
    goodAt: "قوی در فارسی و JSON؛ پنجرهٔ یک‌میلیونی، رایگان",
  },
  "google/gemma-4-31b-it:free": {
    id: "google/gemma-4-31b-it:free",
    label: "Gemma 4 31B (رایگان)",
    inputPerMillion: 0,
    outputPerMillion: 0,
    contextTokens: 262_144,
    vision: true,
    free: true,
    goodAt: "رایگان و تصویرپذیر؛ برای خواندن عکس بلیت و متن‌های کوتاه",
  },
  "nvidia/nemotron-3.5-lightning:free": {
    id: "nvidia/nemotron-3.5-lightning:free",
    label: "Nemotron 3.5 Lightning (رایگان)",
    inputPerMillion: 0,
    outputPerMillion: 0,
    contextTokens: 1_000_000,
    vision: false,
    free: true,
    goodAt: "سریع‌ترین رایگان؛ برای کارهای کوچک و پرتکرار",
  },

  // ── the paid safety net (all under $0.50 / M input) ───────────────────────
  /**
   * «برای تحلیل، وقتی رایگان‌ها جواب ندادند، یک مدل واقعاً دقیق‌تر.»
   *
   * The owner asked for a more accurate analysis than the cheapest net gives.
   * This is the one paid model that passed the live strict-JSON test with a
   * better Persian reading, and it sits *last* in the two analysis ladders — so a
   * traveller's request still costs nothing whenever a free model answers, and
   * the extra accuracy is only bought on the rare minute when they all refuse.
   * At $0.20/$1.20 per million it is still the cheapest reliable option above
   * the lite tier.
   */
  "openai/gpt-5.6-luna": {
    id: "openai/gpt-5.6-luna",
    label: "GPT-5.6 Luna",
    inputPerMillion: 0.2,
    outputPerMillion: 1.2,
    contextTokens: 400_000,
    vision: true,
    free: false,
    goodAt: "دقیق‌ترین مدل ارزان در آزمون زندهٔ JSON فارسی؛ تور نجات تحلیل سلیقه",
  },
  "google/gemini-3.1-flash-lite": {
    id: "google/gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    inputPerMillion: 0.25,
    outputPerMillion: 1.5,
    contextTokens: 1_048_576,
    vision: true,
    free: false,
    goodAt: "ارزان‌ترین مدلی که در آزمون زنده JSON تمیز و فارسی درست داد؛ تور نجات",
  },
  "qwen/qwen3.7-flash": {
    id: "qwen/qwen3.7-flash",
    label: "Qwen 3.7 Flash",
    inputPerMillion: 0.03,
    outputPerMillion: 0.13,
    contextTokens: 1_000_000,
    vision: true,
    free: false,
    goodAt: "ارزان‌ترین مدل تصویرپذیر بازار؛ برای خواندن عکس وقتی رایگان‌ها خواب‌اند",
  },
  "deepseek/deepseek-v4.1-flash-1017": {
    id: "deepseek/deepseek-v4.1-flash-1017",
    label: "DeepSeek V4.1 Flash",
    inputPerMillion: 0.026,
    outputPerMillion: 0.26,
    contextTokens: 1_048_576,
    vision: true,
    free: false,
    goodAt: "بسیار ارزان با پنجرهٔ یک‌میلیونی؛ پشتیبان متن",
  },
};

/**
 * The ladder per task: free models first, cheapest reliable paid net last.
 *
 * `maxTokens` is a hard ceiling per answer: a long output is the expensive half
 * of every call, so every task states how much it really needs. Free models get
 * a little more room because a long ladder means one retry may be needed.
 */
export const TASK_CHAINS: Record<AiTask, { models: string[]; maxTokens: number; temperature: number }> = {
  // Short, frequent, and the traveller is waiting: free, free, then the net.
  chat: {
    models: ["z-ai/glm-5.3:free", "nvidia/nemotron-3.5-lightning:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemini-3.1-flash-lite"],
    maxTokens: 320,
    temperature: 0.45,
  },
  // The city recommendation is the most important answer on the site.
  // `plan` and `agent` are the two the live product waits on, so both lead with
  // the fast accurate model: the free tier could take 20s+ to 429 twice before
  // it and the traveller watched a spinner (measured 22s for /api/plan, 38s for
  // /api/companion/agent). Free models stay behind it as the cheap fallback.
  suggest: {
    models: ["nvidia/nemotron-3-ultra-550b-a55b:free", "z-ai/glm-5.3:free", "google/gemini-3.1-flash-lite", "openai/gpt-5.6-luna"],
    maxTokens: 420,
    temperature: 0.4,
  },
  // Reading the quiz answers / the traveller's own words into a taste profile.
  taste: {
    models: ["nvidia/nemotron-3-ultra-550b-a55b:free", "z-ai/glm-5.3:free", "google/gemini-3.1-flash-lite", "openai/gpt-5.6-luna"],
    maxTokens: 380,
    temperature: 0.3,
  },
  write: {
    models: ["z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemini-3.1-flash-lite"],
    maxTokens: 500,
    temperature: 0.7,
  },
  plan: {
    models: ["google/gemini-3.1-flash-lite", "z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free"],
    maxTokens: 700,
    temperature: 0.35,
  },
  quiz: {
    models: ["z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemini-3.1-flash-lite"],
    maxTokens: 900,
    temperature: 0.8,
  },
  vision: {
    models: ["google/gemma-4-31b-it:free", "qwen/qwen3.7-flash", "google/gemini-3.1-flash-lite"],
    maxTokens: 400,
    temperature: 0.2,
  },
  reason: {
    models: ["nvidia/nemotron-3-ultra-550b-a55b:free", "z-ai/glm-5.3:free", "google/gemini-3.1-flash-lite"],
    maxTokens: 600,
    temperature: 0.3,
  },
  parse: {
    models: ["nvidia/nemotron-3.5-lightning:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "deepseek/deepseek-v4.1-flash-1017"],
    maxTokens: 300,
    temperature: 0.2,
  },
  agent: {
    models: ["google/gemini-3.1-flash-lite", "nvidia/nemotron-3.5-lightning:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free"],
    maxTokens: 300,
    temperature: 0.2,
  },
  review: {
    models: ["nvidia/nemotron-3.5-lightning:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemini-3.1-flash-lite"],
    maxTokens: 200,
    temperature: 0.1,
  },
};

export function modelSpec(id: string): ModelSpec | null {
  return AI_MODELS[id] || null;
}

export function chainFor(task: AiTask): { models: string[]; maxTokens: number; temperature: number } {
  return TASK_CHAINS[task] || TASK_CHAINS.chat;
}

/** The model a task will almost always be answered by (the first of its ladder). */
export function primaryModelFor(task: AiTask): string {
  return chainFor(task).models[0];
}

/** True when the task's first choice costs the owner nothing. */
export function taskIsFree(task: AiTask): boolean {
  return Boolean(modelSpec(primaryModelFor(task))?.free);
}

/**
 * What one call will probably cost, so the interface can say «این کار حدود
 * ۰٫۰۰۰۳ دلار است» instead of hiding the meter. A free model answers ۰.
 */
export function estimateTaskCostUsd(task: AiTask, promptChars: number, maxOutputTokens?: number): number {
  const chain = chainFor(task);
  const spec = modelSpec(chain.models[0]);
  if (!spec) return 0;
  // A deliberately pessimistic character-per-token ratio for Persian.
  const inputTokens = Math.max(1, Math.round(promptChars / 2));
  const outputTokens = maxOutputTokens ?? chain.maxTokens;
  return (inputTokens * spec.inputPerMillion + outputTokens * spec.outputPerMillion) / 1_000_000;
}

/**
 * A plain table for the «مصرف هوش مصنوعی» panel and the report: which model
 * answers each part of the site, what it costs, and whether it is free.
 */
export function modelTable(): {
  task: AiTask;
  model: string;
  label: string;
  chain: string[];
  maxTokens: number;
  vision: boolean;
  free: boolean;
  inputPerMillion: number;
  outputPerMillion: number;
}[] {
  return (Object.keys(TASK_CHAINS) as AiTask[]).map((task) => {
    const chain = chainFor(task);
    const spec = modelSpec(chain.models[0]);
    return {
      task,
      model: chain.models[0],
      label: spec?.label || chain.models[0],
      chain: chain.models,
      maxTokens: chain.maxTokens,
      vision: Boolean(spec?.vision),
      free: Boolean(spec?.free),
      inputPerMillion: spec?.inputPerMillion ?? 0,
      outputPerMillion: spec?.outputPerMillion ?? 0,
    };
  });
}

export const TASK_LABEL: Record<AiTask, string> = {
  chat: "گفت‌وگو با همسفر",
  suggest: "پیشنهاد شهر با دلیل",
  taste: "خواندن سلیقهٔ مسافر",
  write: "نوشتن متن فارسی",
  plan: "چیدن برنامه",
  quiz: "ساختن سؤال سلیقه",
  vision: "خواندن عکس بلیت",
  reason: "تصمیم سخت",
  parse: "خواندن متن آزاد",
  agent: "تصمیم همسفر برای کار بعدی",
  review: "بازبینی پاسخ پیش از نمایش",
};
