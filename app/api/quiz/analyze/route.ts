import { NextRequest, NextResponse } from "next/server";
import { AiBudgetError } from "../../../../lib/ai-budget";
import {
  analysisPrompt,
  localAnalysis,
  sanitizeAnalysis,
  type AiAnalysis,
} from "../../../../lib/quiz-ai";
import { QUIZ_SETS, findQuizSet } from "../../../../lib/quiz-sets";
import type { QuizAnswers, QuizQuestion } from "../../../../lib/start-flow";

import { askJsonWithMeta } from "@/lib/ai-openrouter";
import { aiKeyConfigured } from "@/lib/ai-key-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_OUTPUT_TOKENS = 1200;

function extractJson(content: string): unknown {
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
 * Rebuilds the question list the client answered, from the curated sets.
 *
 * The client sends the `setId` it drew, so the weights and the options come
 * back exactly as the traveller saw them. Without an id, every set is searched
 * by key — the same engine that ranked the cities can still read the answers.
 */
function questionsFromClient(raw: unknown, setId: string): QuizQuestion[] {
  const set = findQuizSet(setId);
  const sources = set ? [set] : QUIZ_SETS;
  const byKey = new Map<string, QuizQuestion>();
  for (const source of sources) {
    for (const question of source.questions) if (!byKey.has(question.key)) byKey.set(question.key, question);
  }
  const out: QuizQuestion[] = [];
  if (!Array.isArray(raw)) return out;
  for (const entry of raw) {
    const row = (entry ?? {}) as Record<string, unknown>;
    const key = typeof row.key === "string" ? row.key : "";
    const prompt = typeof row.prompt === "string" ? row.prompt.slice(0, 200) : "";
    // Mixed rounds use a trusted set slug + original key. Resolve back to the
    // actual bank entry, never to another theme sharing the same key.
    const [sourceId, sourceKey] = key.split("::");
    const sourceQuestion = sourceKey ? findQuizSet(sourceId)?.questions.find((q) => q.key === sourceKey) : undefined;
    const known = sourceQuestion ? { ...sourceQuestion, key } : byKey.get(key);
    if (known) {
      out.push(known);
      continue;
    }
    // A model-written question: keep the prompt and the option labels only, so
    // the reply can be described back to the traveller.
    const labels = Array.isArray(row.options) ? row.options.filter((item): item is string => typeof item === "string").slice(0, 4) : [];
    if (!key || !prompt || labels.length < 2) continue;
    out.push({
      key,
      prompt,
      aside: "",
      options: labels.map((label, index) => ({ id: `o${index}`, label, weights: {}, hint: "" })),
    });
  }
  return out.slice(0, 20);
}

/**
 * How long the traveller waits for the written analysis.
 *
 * The result screen is already complete without it (the local engine names real
 * cities from the same answers), so this is an enrichment with a hard ceiling —
 * a sweep of the live site measured ۲۷ seconds for one visit before this limit.
 */
const ANALYSIS_DEADLINE_MS = 9_000;

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("ANALYSIS_DEADLINE")), Math.max(500, ms));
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

async function askModel(prompt: string, timeoutMs = ANALYSIS_DEADLINE_MS - 1_000) {
  // «پیشنهاد با دلیل» — a small structured answer that must never invent a city.
  // The model that really answered is returned too, so the answer's confidence
  // and the owner's report both name the truth instead of the chain's first id.
  return await askJsonWithMeta({
    task: "suggest",
    title: "Safarino Quiz Analysis",
    maxTokens: MAX_OUTPUT_TOKENS,
    timeoutMs,
    system:
      "تو یک مشاور سفر ایرانی هستی. اول سلیقه و تیپ مسافر را تحلیل می‌کنی، بعد فقط از فهرست شهرهای داده‌شده انتخاب می‌کنی. قیمت و جاذبه از خودت نمی‌سازی و فقط JSON معتبر می‌دهی.",
    prompt,
  });
}

/**
 * Reads the answers and names the cities that fit.
 *
 * The model is asked first; whatever it returns is checked against the real city
 * list and the traveller's budget. If the budget is out, the model is skipped
 * entirely and the local engine answers — the traveller never sees an error.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "بدنه درخواست باید JSON معتبر باشد." }, { status: 400 });
  }

  const origin = typeof body.origin === "string" ? body.origin.slice(0, 60) : "";
  const travellers = Math.min(9, Math.max(1, Math.round(Number(body.travellers) || 1)));
  const daysRaw = Number(body.days);
  const days = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 14 ? Math.round(daysRaw) : null;
  const budgetRaw = Number(body.budgetMillions);
  const budgetMillions = Number.isFinite(budgetRaw) && budgetRaw > 0 ? Math.round(budgetRaw) : null;
  const freeText = typeof body.freeText === "string" ? body.freeText.slice(0, 400) : "";
  const setId = typeof body.setId === "string" ? body.setId.slice(0, 40) : "";
  const questions = questionsFromClient(body.questions, setId);
  const answers: QuizAnswers =
    body.answers && typeof body.answers === "object"
      ? Object.fromEntries(
          Object.entries(body.answers as Record<string, unknown>)
            .filter(([, value]) => typeof value === "string")
            .slice(0, 25)
            .map(([key, value]) => [key, String(value).slice(0, 80)]),
        )
      : {};

  const fallback: AiAnalysis = localAnalysis(questions, answers, { budgetMillions, travellers, origin, freeText, days });

  if (!freeText && (!questions.length || !questions.some((q) => q.options.some((option) => option.id === answers[q.key])))) {
    return NextResponse.json({ success: true, analysis: fallback, note: "پاسخ کافی نبود؛ نتیجه با موتور داخلی ساخته شد." });
  }

  if (!aiKeyConfigured()) {
    return NextResponse.json({ success: true, analysis: fallback });
  }

  const answered = questions
    .filter((question) => answers[question.key])
    .map((question) => ({
      prompt: question.prompt,
      label: question.options.find((option) => option.id === answers[question.key])?.label || answers[question.key],
    }));

  const prompt = analysisPrompt({ origin, travellers, budgetMillions, days, freeText, answers: answered });

  /**
   * One call decides. `askJsonWithMeta` already walks the whole ladder (free
   * models first, the cheap net last) and tells us which one answered — the
   * route used to loop the chain itself, so every answer was labelled with the
   * first model of the chain even when a fallback had produced it.
   */
  try {
    const result = await withDeadline(askModel(prompt), ANALYSIS_DEADLINE_MS);
    const analysis = sanitizeAnalysis(result.raw, { budgetMillions, travellers, origin, fallback, days });
    return NextResponse.json({
      success: true,
      analysis,
      meta: { model: result.model, free: result.free, costMicros: result.costMicros, generatedAt: new Date().toISOString() },
    });
  } catch (caught) {
    if (caught instanceof AiBudgetError) {
      return NextResponse.json({
        success: true,
        analysis: fallback,
        note: "سهم هوش مصنوعی تمام شده؛ نتیجه با موتور داخلی سفرینو ساخته شد.",
      });
    }
    return NextResponse.json({
      success: true,
      analysis: fallback,
      note: "نوشتن تحلیل طول کشید؛ شهرها با موتور داخلی سفرینو و از همان پاسخ‌های تو انتخاب شدند.",
    });
  }
}
