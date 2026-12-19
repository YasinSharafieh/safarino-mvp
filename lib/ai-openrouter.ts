/**
 * One small, shared way to ask the model for JSON.
 *
 * Every AI feature in Safarino uses this helper, so there is exactly one place
 * that knows about the budget guard, the model fallback, the timeout and the
 * «return JSON only» instruction. A feature that cannot get an answer throws,
 * and its own route decides what the honest local answer looks like.
 */

import { siteUrl } from "./site";
import { reserveAiBudget, settleAiBudget, usageCostMicros, paidNetEnabled } from "./ai-budget";
import { chainFor, modelSpec, type AiTask } from "./ai-models";
import { resolveAiKey, usingUserKey } from "./ai-key-server";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export type AskJsonOptions = {
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  title?: string;
  timeoutMs?: number;
  /**
   * Which job this is. The task decides the model chain and the token ceiling,
   * so a cheap question never pays for an expensive model and a hard call is
   * never answered by the smallest one.
   */
  task?: AiTask;
  /** A photo the model has to read (a ticket, a receipt). Base64, no data: prefix. */
  image?: { dataUrl: string; mime?: string };
};

export function extractJson(content: string): unknown {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("AI response was not valid JSON");
  }
}

/**
 * The answer, plus which model actually produced it.
 *
 * «از کدام مدل جواب آمد؟» is not a curiosity: it decides how much the answer is
 * trusted, and it is what the owner's report has to print. The old helper threw
 * that information away, so a caller could not tell a strong free model from the
 * cheapest safety net — and the quiz route, which looped the chain itself, ended
 * up tagging every answer with the *first* model whatever really answered.
 */
export type AskResult = { raw: unknown; model: string; free: boolean; costMicros: number };

/** Throws when neither the primary nor the fallback model answered. */
export async function askJsonWithMeta(options: AskJsonOptions): Promise<AskResult> {
  const apiKey = resolveAiKey();
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not configured");
  // کلید خودِ مسافر را صاحب پروژه هزینه نمی‌کند، پس گارد بودجهٔ او را دور می‌زنیم
  // (و به Redis هم نیازی نیست). با کلید سرور، همان گارد قبلی برقرار است.
  const chargeOwner = !usingUserKey();
  const chain = chainFor(options.task || "chat");
  const maxTokens = Math.min(options.maxTokens ?? chain.maxTokens, chain.maxTokens);
  const temperature = options.temperature ?? chain.temperature;
  const models = options.image
    ? chain.models.filter((id) => modelSpec(id)?.vision)
    : chain.models;
  // Owner-funded end-user traffic must never fall through to a paid model
  // *unless the owner has consented by setting a monthly ceiling*. Without that
  // consent the paid top of every TASK_CHAINS ladder was unreachable, so a
  // 429 on the free tier silently degraded chat / write / plan / quiz to the
  // local answer. With a ceiling set, the free models are still tried first
  // (chain order is kept) and the paid model is only the net under them.
  const paidNet = chargeOwner && paidNetEnabled();
  const attemptModels = chargeOwner && !paidNet ? models.filter((id) => modelSpec(id)?.free) : models;
  if (!attemptModels.length) throw new Error("No eligible free AI model is available");
  let lastError: unknown = null;

  const messages = [
    { role: "system", content: options.system },
    {
      role: "user",
      content: options.image
        ? [
            { type: "text", text: options.prompt },
            { type: "image_url", image_url: { url: options.image.dataUrl } },
          ]
        : options.prompt,
    },
  ];

  async function askOnce(model: string, tokenBudget: number): Promise<{ content: string; usage: unknown; finish: string }> {
    const response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": siteUrl(),
        "X-Title": options.title || "Safarino",
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: tokenBudget,
        response_format: { type: "json_object" },
        // OpenRouter returns per-request usage, including cost, when asked.
        usage: { include: true },
        // Some families spend the whole output budget thinking and then hand
        // back `content: null`. Asking them not to is a hint, not a contract —
        // hence the retry with a bigger budget below.
        reasoning: { exclude: true },
        messages,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
    });
    if (!response.ok) throw new Error(`OpenRouter ${model} returned ${response.status}`);
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const finish = String(payload?.choices?.[0]?.finish_reason || "");
    return { content: typeof content === "string" ? content : "", usage: payload?.usage, finish };
  }

  for (const model of attemptModels) {
    // A free model reserves nothing and is never refused; a paid net model may
    // be refused when a monthly ceiling has been configured and reached.
    const reservation = chargeOwner ? await reserveAiBudget(model, options.prompt, maxTokens) : null;
    let actual = 0;
    try {
      const first = await askOnce(model, maxTokens);
      actual += usageCostMicros(model, first.usage as never);
      let content = first.content;
      // The budget ran out mid-sentence → one more go with double the room.
      if (!content.trim() && first.finish === "length") {
        const second = await askOnce(model, Math.min(maxTokens * 2, 2_000));
        actual += usageCostMicros(model, second.usage as never);
        content = second.content;
      }
      if (!content.trim()) throw new Error("empty response");
      return { raw: extractJson(content), model, free: Boolean(modelSpec(model)?.free), costMicros: actual };
    } catch (error) {
      lastError = error;
    } finally {
      if (reservation) await settleAiBudget(reservation, actual);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI request failed");
}

/** The answer alone, for the many callers that only need the JSON. */
export async function askJson(options: AskJsonOptions): Promise<unknown> {
  const result = await askJsonWithMeta(options);
  return result.raw;
}

/** A short, plain Persian line the model wrote — or nothing at all. */
export function shortText(value: unknown, limit = 400): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, limit);
}
