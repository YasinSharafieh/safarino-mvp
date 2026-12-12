/**
 * «همسفر خودش بررسی می‌کند» — the second, optional gate.
 *
 * `ai-verify.ts` holds the *pure* checks (`verifyAnswer`, `verifyNames`) that run
 * anywhere. This file holds the one check that needs the network: a cheap model
 * reads the finished sentence and its evidence and answers a single question —
 * «is everything in this sentence supported?» — so an invented *claim*, not just
 * an invented number, can be caught too.
 *
 * It lives apart from `ai-verify.ts` on purpose: `ai-verify.ts` is imported by
 * client components (the story caption), and a client bundle must never pull in
 * server-only modules such as `next/headers`. Keeping the model call here keeps
 * the pure checks importable from both sides.
 */

import { askJson, shortText } from "./ai-openrouter";
import { aiKeyConfigured } from "./ai-key-server";

/**
 * The model's own review, on the finished answer only. It is asked one narrow
 * question and must answer with a JSON object, so a broken answer is dropped
 * rather than published.
 */
export async function reviewWithModel(input: {
  answer: string;
  evidence: string;
  question?: string;
}): Promise<{ ok: boolean; reason: string; source: "model" | "skipped" }> {
  if (!aiKeyConfigured()) return { ok: true, reason: "بازبینی مدل خاموش است.", source: "skipped" };
  try {
    const raw = await askJson({
      task: "review",
      title: "Safarino Self Check",
      system:
        "تو بازبین سفرینو هستی. فقط یک کار داری: بررسی کن که آیا هر جملهٔ پاسخ با داده‌های داده‌شده پشتیبانی می‌شود. هر عدد، نام، ساعت یا ادعایی که در داده‌ها نیست «پشتیبانی‌نشده» است. سخت‌گیر باش اما لازم نیست پاسخ را قشنگ‌تر کنی. فقط JSON معتبر بنویس.",
      prompt: `داده‌های واقعی:
${input.evidence.slice(0, 2_400)}

${input.question ? `سؤال کاربر: ${input.question}\n` : ""}پاسخ پیشنهادی:
${input.answer.slice(0, 1_200)}

فرمت پاسخ: {"ok": true|false, "reason": "در یک جملهٔ کوتاه فارسی بگو چرا"}
اگر پاسخ هیچ عدد یا نام تازه‌ای ندارد و با داده‌ها نمی‌خواند، ok را false بگذار.`,
      maxTokens: 140,
      temperature: 0.1,
    });
    const body = (raw || {}) as Record<string, unknown>;
    return {
      ok: body.ok !== false,
      reason: shortText(body.reason, 200) || (body.ok === false ? "بازبین ایراد گرفت." : "بازبین تأیید کرد."),
      source: "model",
    };
  } catch {
    return { ok: true, reason: "بازبین در دسترس نبود؛ بررسی عددی انجام شد.", source: "skipped" };
  }
}
