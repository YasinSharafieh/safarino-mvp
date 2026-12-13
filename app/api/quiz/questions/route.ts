import { NextRequest, NextResponse } from "next/server";
import { AiBudgetError } from "../../../../lib/ai-budget";
import { applyRewrites, rewritePrompt, type AiQuestion } from "../../../../lib/quiz-ai";
import { drawQuizSet, findQuizSet } from "../../../../lib/quiz-sets";
import { getProviderCache, setProviderCache } from "../../../../lib/provider-cache";
import { chainFor } from "@/lib/ai-models";
import { askJson } from "@/lib/ai-openrouter";
import { aiKeyConfigured } from "@/lib/ai-key-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A written set is reused for a while, so the traveller after this one gets the
 * same fresh wording with no wait — and the budget is not spent rewording the
 * same ten questions for every visitor.
 */
const SET_TTL_SECONDS = 3 * 60 * 60;

/** Every curated set has exactly ten four-choice questions. */
const WANTED = 10;

/**
 * How long a traveller may wait for the fresh wording before the curated set
 * answers exactly as written. Nine seconds covers one small model call; the
 * sweep on the live site measured ۴۳ seconds before any limit existed.
 */
const DEADLINE_MS = 9_000;

/** A promise that resolves, or rejects when the clock runs out. */
function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("QUIZ_DEADLINE")), Math.max(500, ms));
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * «لحن تازه برای سؤال‌های واقعی» — one short call.
 *
 * The model never invents a question: it is handed the ten real ones of the set
 * the traveller is on and asked to say each differently. That answer is a
 * handful of short sentences, so it arrives in a couple of seconds instead of
 * the twenty-plus a full set with weights took — and the options, the weights,
 * the reveals and the scoring stay exactly the ones Safarino can stand behind.
 */
async function reword(base: AiQuestion[], origin: string, travellers: number, timeoutMs: number): Promise<AiQuestion[]> {
  const parsed = await askJson({
    task: "quiz",
    title: "Safarino Quiz",
    maxTokens: 900,
    timeoutMs,
    system:
      "تو یک مشاور سفر ایرانی هستی که سؤال‌های سلیقه را با لحنی گرم، کوتاه و محاوره‌ای بازنویسی می‌کند. فقط JSON معتبر به فارسی می‌نویسی و هیچ سؤال، گزینه یا شهر تازه‌ای نمی‌سازی.",
    prompt: rewritePrompt({
      questions: base.map((question) => ({ key: question.key, prompt: question.prompt, aside: question.aside })),
      origin,
      travellers,
    }),
  });
  return applyRewrites(base, parsed);
}

/**
 * One curated questionnaire for the «where should I go?» door.
 *
 * The client draws one of the twenty sets at random and sends its `setId`; the
 * route answers with that exact set — the same ten questions, options, weights
 * and plain-language reads — optionally with the prompts freshly worded. When
 * the model is unavailable or the budget is out, the set is returned as written.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const origin = typeof body.origin === "string" ? body.origin.slice(0, 60) : "";
  const travellers = Math.min(9, Math.max(1, Math.round(Number(body.travellers) || 1)));
  const setId = typeof body.setId === "string" ? body.setId.slice(0, 40) : "";
  // The client always sends the set it just drew; a missing id falls back to a
  // fresh random set so the endpoint is still useful on its own.
  const set = findQuizSet(setId) ?? drawQuizSet();
  const bank = set.questions.slice(0, WANTED);

  const local = { success: true, questions: bank, source: "local" as const, setId: set.id };

  if (!aiKeyConfigured()) {
    return NextResponse.json({ ...local, note: "بدون سرویس هوش مصنوعی، همین مجموعهٔ منتخب سفرینو نمایش داده شد." });
  }

  // Keyed by the set and the route a traveller is on, not by their token: two
  // visitors on the same route share one freshly worded set for a few hours,
  // which is what keeps the wait and the budget down.
  const cacheKey = `safarino:quiz-set:v5:${set.id}:${origin.replace(/\s+/g, "-") || "any"}:${travellers}`;
  const cached = await getProviderCache<{ questions: AiQuestion[] }>(cacheKey);
  const cachedQuestions = Array.isArray(cached?.questions) ? cached!.questions : [];
  if (cachedQuestions.length >= WANTED) {
    return NextResponse.json({ ...local, questions: cachedQuestions, source: "ai", cached: true });
  }

  const startedAt = Date.now();
  try {
    const questions = await withDeadline(reword(bank, origin, travellers, DEADLINE_MS - 1_500), DEADLINE_MS);
    const changed = questions.filter((question, index) => question.prompt !== bank[index]?.prompt).length;
    if (!changed) throw new Error("Nothing was reworded");
    await setProviderCache(cacheKey, { questions }, SET_TTL_SECONDS);
    return NextResponse.json({
      ...local,
      questions,
      source: "ai",
      meta: { model: chainFor("quiz").models[0], reworded: changed, generatedAt: new Date().toISOString(), ms: Date.now() - startedAt },
    });
  } catch (caught) {
    if (caught instanceof AiBudgetError) {
      return NextResponse.json({
        ...local,
        note: "سهم هوش مصنوعی این ماه تمام شده؛ همین مجموعهٔ منتخب سفرینو نمایش داده شد و همهٔ گزینه‌ها واقعی‌اند.",
      });
    }
    return NextResponse.json({
      ...local,
      note:
        caught instanceof Error && caught.message === "QUIZ_DEADLINE"
          ? "لحن تازه دیر آماده می‌شد؛ برای اینکه معطل نمانی، همین مجموعهٔ منتخب سفرینو نمایش داده شد."
          : undefined,
    });
  }
}
