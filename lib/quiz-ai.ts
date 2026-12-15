/**
 * The conversation that decides «کجا بروم؟» — asked and read by the model,
 * grounded in the real city list.
 *
 * Two AI calls, both cheap and both optional:
 *   ask()     — ten fresh four-option questions, different from the last set,
 *               covering budget, company, transport, climate and taste.
 *   analyze() — reads the answers and names Iranian cities with a reason each.
 *
 * Hard rules enforced here, not by trust:
 *  • a question must have exactly four options and a key;
 *  • weights may only mention the seven tastes Safarino knows;
 *  • a suggested city must exist in PROFILED_CITIES (real Iranian city with a
 *    real character), otherwise it is dropped;
 *  • if anything is missing or the budget is out, the local engine answers.
 */

import { PROFILED_CITIES, estimatedTripCost } from "./city-profiles";
import { DISCOVER_MOODS, type DiscoverMood } from "./discover";
import { describeTrip, drawQuestions, scoreAnswers, suggestCities, type QuizAnswers, type QuizQuestion } from "./start-flow";

export type AiQuestion = QuizQuestion;

export type AiSuggestion = {
  name: string;
  reason: string;
  /** Rough cost of the suggested trip, shown so the traveller can judge it. */
  estimatedToman?: number;
};

export type AiAnalysis = {
  headline: string;
  summary: string;
  moods: DiscoverMood[];
  cities: AiSuggestion[];
  days: number | null;
  budgetMillions: number | null;
  source: "ai" | "local";
};

const MOOD_SET = new Set<string>(DISCOVER_MOODS);
const CITY_NAMES = new Set(PROFILED_CITIES.map((city) => city.name));

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Keeps only what a question needs, and refuses anything malformed. */
export function sanitizeQuestions(raw: unknown, limit = 10): AiQuestion[] {
  if (!Array.isArray(raw)) return [];
  const questions: AiQuestion[] = [];
  const seenKeys = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const key = text(row.key, 24).replace(/[^a-z0-9_]/gi, "");
    const prompt = text(row.prompt, 140);
    const aside = text(row.aside, 160);
    const options = Array.isArray(row.options) ? row.options : [];
    if (!key || !prompt || seenKeys.has(key) || options.length !== 4) continue;
    const cleanOptions = options.map((option, index) => {
      const item = (option ?? {}) as Record<string, unknown>;
      const id = text(item.id, 24) || `o${index}`;
      const label = text(item.label, 80);
      const weights: Partial<Record<DiscoverMood, number>> = {};
      const rawWeights = (item.weights ?? {}) as Record<string, unknown>;
      for (const [mood, weight] of Object.entries(rawWeights)) {
        if (!MOOD_SET.has(mood)) continue;
        const number = Number(weight);
        if (Number.isFinite(number) && number !== 0) weights[mood as DiscoverMood] = Math.max(-3, Math.min(3, number));
      }
      const dailyToman = Number(item.dailyToman);
      const days = Number(item.days);
      const reveals = text(item.reveals, 220);
      return {
        id,
        label,
        weights,
        hint: text(item.hint, 40) || undefined,
        // The plain-language read of the choice travels with the option; the
        // reword pass never touches it, so what the traveller is told stays true.
        ...(reveals ? { reveals } : {}),
        ...(Number.isFinite(dailyToman) && dailyToman > 0 ? { dailyToman: Math.round(dailyToman) } : {}),
        ...(Number.isFinite(days) && days >= 1 && days <= 10 ? { days: Math.round(days) } : {}),
      };
    });
    if (cleanOptions.some((option) => !option.label)) continue;
    if (!cleanOptions.some((option) => Object.keys(option.weights).length)) continue;
    seenKeys.add(key);
    questions.push({ key: key as QuizQuestion["key"], prompt, aside, options: cleanOptions });
    if (questions.length >= limit) break;
  }
  return questions;
}

/**
 * Rewording, not inventing.
 *
 * The twelve questions, their four options and their weights already exist in
 * the real bank — that is what makes the result correct. Writing twelve fresh
 * questions *with* weights, though, is a long answer: the cheap models produce
 * it at about three seconds per question, which is why a written set never
 * arrived in time. So the model is given the twelve questions and asked only to
 * say each one differently, in the traveller's own tone — a short answer that
 * comes back in a couple of seconds, changes with every visit, and can never
 * break the scoring because the keys, options and weights stay Safarino's own.
 */
export function rewritePrompt(input: {
  questions: { key: string; prompt: string; aside: string }[];
  origin: string;
  travellers: number;
}): string {
  const list = input.questions
    .map((question, index) => `${index + 1}. کلید ${question.key} — «${question.prompt}» (${question.aside})`)
    .join("\n");
  return `این سؤال‌های آزمون سلیقهٔ سفر است. همان‌ها را با لحنی تازه، کوتاه، محاوره‌ای و طبیعی بازنویسی کن؛ نه موضوع را عوض کن، نه گزینه‌ای اضافه کن، و هیچ سؤال تازه‌ای نساز.
مبدأ احتمالی ${input.origin || "نامشخص"}؛ ${input.travellers} نفر.
${list}

فقط JSON معتبر بده، بدون متن اضافه، در این ساختار (کلید هر سؤال همان کلید بالا بماند):
{"questions":[{"key":"همان کلید","prompt":"سؤال بازنویسی‌شده","aside":"یک جملهٔ کوتاه مقدمه"}]}`;
}

/**
 * Puts the model's wording on the real questions: a key that does not exist in
 * the bank is thrown away, a short or empty sentence is ignored, and the options
 * and weights are never taken from the answer.
 */
export function applyRewrites(base: AiQuestion[], raw: unknown): AiQuestion[] {
  const list = Array.isArray((raw as Record<string, unknown>)?.questions)
    ? ((raw as Record<string, unknown>).questions as unknown[])
    : Array.isArray(raw)
      ? (raw as unknown[])
      : [];
  const byKey = new Map<string, { prompt: string; aside: string }>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const key = text(row.key, 24).replace(/[^a-z0-9_]/gi, "");
    const prompt = text(row.prompt, 140);
    const aside = text(row.aside, 160);
    if (!key || prompt.length < 8) continue;
    byKey.set(key, { prompt, aside });
  }
  let rewritten = 0;
  const questions = base.map((question) => {
    const written = byKey.get(question.key);
    if (!written) return question;
    rewritten += 1;
    return { ...question, prompt: written.prompt, aside: written.aside || question.aside };
  });
  return rewritten >= 4 ? questions : base;
}

/**
 * The twelve subjects a taste test has to cover. They are split across parallel
 * model calls, because one call asking for all twelve is longer than the cheap
 * models' token ceiling — the answer got cut off and the whole set was lost.
 */
export const QUIZ_TOPICS = [
  "با چه کسی سفر می‌کند",
  "وسیلهٔ رفتن",
  "آب‌وهوای دلخواه",
  "نوع جاذبه‌ای که دوست دارد",
  "چقدر شلوغی را می‌پسندد",
  "ریتم و سرعت سفر",
  "نوع اقامتگاه",
  "خوراک و تجربهٔ محلی",
  "چیزی که در سفر آزارش می‌دهد",
  "ترجیح بین سفر شهری و طبیعت",
  "یک‌جا ماندن یا هر روز جای تازه",
  "استراحت یا کشف",
] as const;

export function questionsPrompt(input: {
  origin: string;
  travellers: number;
  version: string;
  avoidPrompts: string[];
  /** How many questions this call should write (the rest come from another call). */
  count?: number;
  /** Which subjects this call covers — so parallel calls never overlap. */
  topics?: readonly string[];
}): string {
  const cities = PROFILED_CITIES.slice(0, 40).map((city) => `${city.name}(${city.moods.join("،")})`).join(" | ");
  return `تو یک مشاور سفر ایرانی هستی که می‌خواهد سلیقهٔ یک مسافر را از صفر بشناسد.
برای او دقیقاً ${new Intl.NumberFormat("fa-IR").format(input.count ?? 12)} سؤال چهارگزینه‌ای بساز که با جواب‌هایشان بتوانی بهترین شهر ایران را برایش انتخاب کنی.
شرایط: مبدأ احتمالی ${input.origin}؛ ${input.travellers} نفر؛ نسخهٔ ${input.version}.
سؤال‌ها باید این موضوع‌ها را کامل پوشش دهند (هر کدام یک سؤال، و هر سؤال یک مفهوم تازه — نه دو سؤال شبیه هم): ${(input.topics && input.topics.length ? input.topics : QUIZ_TOPICS).join("؛ ")}.
سؤال بودجه را نپرس؛ بودجه در پایان به‌صورت یک عدد از خودش پرسیده می‌شود.
سؤال‌ها کوتاه، طبیعی، محاوره‌ای و بدون تکرار باشند و با این سؤال‌ها یکسان نباشند: ${input.avoidPrompts.join(" / ") || "—"}
هر گزینه باید weight روی دسته‌های زیر بدهد (فقط از این هفت): ${DISCOVER_MOODS.join("، ")}.
اگر گزینه‌ای هزینهٔ روزانه را عوض می‌کند، dailyToman (تومان برای هر نفر در روز) را هم بده.
فقط JSON معتبر بده، بدون متن اضافه، در این ساختار:
{"questions":[{"key":"english_key","prompt":"...","aside":"...","options":[{"id":"a","label":"...","hint":"...","weights":{"تاریخی":1},"dailyToman":1200000}]}]}
شهرهایی که بعداً پیشنهاد می‌دهی از این فهرست واقعی خواهند بود: ${cities}`;
}

export function analysisPrompt(input: {
  origin: string;
  travellers: number;
  budgetMillions: number | null;
  days: number | null;
  freeText: string;
  answers: { prompt: string; label: string }[];
}): string {
  const cityList = PROFILED_CITIES.map(
    (city) => `${city.name} :: ${city.province} :: ${city.moods.join("،")} :: ${city.tagline} :: ~${Math.round(city.dailyCostToman / 100_000) / 10} میلیون در روز`,
  ).join("\n");
  const answers = input.answers.map((item) => `- ${item.prompt} → ${item.label}`).join("\n") || "—";
  return `تو یک مشاور سفر ایرانیِ باتجربه‌ای. کارت این است که از پاسخ‌های این مسافر یک «تیپ شخصیتی سفر» بسازی و بعد شهرهای ایران را بر اساس همان تیپ انتخاب کنی. تحلیل مهم‌تر از فهرست است: هر شهری که پیشنهاد می‌دهی باید از دل تحلیل بیاید، نه از یک فهرست کلی.

مبدأ: ${input.origin}؛ تعداد نفرات: ${input.travellers}؛ بودجهٔ کل: ${input.budgetMillions ? `${input.budgetMillions} میلیون تومان` : "اعلام نشده"}؛ تعداد روز: ${input.days ?? "اعلام نشده"}.
توضیح آزاد خود مسافر: ${input.freeText || "—"}
پاسخ‌ها:
${answers}

روش کار (به همین ترتیب):
۱) از پاسخ‌ها سه تا پنج نشانهٔ رفتاری بیرون بکش (مثلاً «شلوغی را دوست ندارد»، «دنبال غذا و بازار محلی است»، «بودجه برایش تعیین‌کننده است»). اگر مسافر توضیح آزاد نوشته، آن را جدی‌تر از سؤال‌های چهارگزینه‌ای بگیر.
۲) از این نشانه‌ها یک «تیپ» یک‌جمله‌ای بساز و در «headline» بنویس (مثلاً «مسافر آرامِ طبیعت‌دوست با بودجهٔ متوسط»).
۳) حالا شهر را انتخاب کن: شهری که با این تیپ جور است، نه شهری که برای همه خوب است.

قوانین سخت:
- فقط از این فهرست شهر انتخاب کن (نام دقیقاً همان‌طور که نوشته شده): 
${cityList}
- شهر پیشنهادی باید با بودجهٔ اعلام‌شدهٔ مسافر قابل انجام باشد؛ اگر بودجه کم است شهر نزدیک‌تر و ارزان‌تر بده و در دلیلش همین را بگو.
- هر شهر باید یک «چرا» داشته باشد که به یکی از همان نشانه‌های رفتاری همین مسافر اشاره کند؛ جملهٔ کلی و بی‌ربط مثل «شهر زیبایی است» ممنوع.
- شهر تکراری نده، و اگر شهری صرفاً به‌خاطر نزدیکی به مبدأ پیشنهاد می‌شود در دلیلش صریح بگو.
- چیزی از خودت نساز: نه جاذبه، نه قیمت بلیت، نه هتل. فقط شهر و دلیل.
- بین ۳ تا ۴ شهر بده، مرتب از مناسب‌ترین؛ نفر اول باید همان باشد که بیشترین تطابق را با تیپ دارد.

فقط JSON معتبر، بدون هیچ متن اضافه:
{"headline":"...","summary":"...","days":3,"budgetMillions":20,"moods":["تاریخی"],"cities":[{"name":"...","reason":"..."}]}`;
}

/** The local engine, used when the model is unavailable or the budget is out. */
export function localAnalysis(questions: QuizQuestion[], answers: QuizAnswers, context: { budgetMillions: number | null; travellers: number; origin: string; freeText?: string; days?: number | null }): AiAnalysis {
  const described = context.freeText ? describeTrip(context.freeText) : null;
  const baseResult = described?.result || scoreAnswers(questions, answers);
  const result = { ...baseResult, days: context.days ?? baseResult.days };
  const suggestions = suggestCities(result, { limit: 6, exclude: [context.origin], budgetMillions: context.budgetMillions, travellers: context.travellers, matchedWords: described?.matchedWords || [] });
  return {
    headline: result.headline,
    summary: result.summary,
    moods: result.moods.map((entry) => entry.mood),
    cities: suggestions.map((city) => ({ name: city.name, reason: city.reason, estimatedToman: city.estimatedToman })),
    days: context.days ?? result.days,
    budgetMillions: context.budgetMillions,
    source: "local",
  };
}

/** Reads the model's answer and keeps only what is real. */
export function sanitizeAnalysis(
  raw: unknown,
  context: { budgetMillions: number | null; travellers: number; origin: string; fallback: AiAnalysis; days?: number | null },
): AiAnalysis {
  if (!raw || typeof raw !== "object") return context.fallback;
  const row = raw as Record<string, unknown>;
  const headline = text(row.headline, 80);
  const summary = text(row.summary, 700);
  const moods = Array.isArray(row.moods) ? row.moods.filter((mood): mood is DiscoverMood => MOOD_SET.has(String(mood))).slice(0, 3) : [];
  const proposedDays = Number(row.days);
  const selectedDays = context.days ?? context.fallback.days ?? (Number.isFinite(proposedDays) && proposedDays >= 1 && proposedDays <= 14 ? Math.round(proposedDays) : null);
  const cities: AiSuggestion[] = [];
  if (Array.isArray(row.cities)) {
    for (const entry of row.cities) {
      const item = (entry ?? {}) as Record<string, unknown>;
      const name = text(item.name, 40);
      if (!CITY_NAMES.has(name) || name === context.origin) continue;
      if (cities.some((city) => city.name === name)) continue;
      const city = PROFILED_CITIES.find((profile) => profile.name === name);
      cities.push({
        name,
        reason: text(item.reason, 220) || city?.tagline || "",
        estimatedToman: city && selectedDays ? estimatedTripCost(city, selectedDays, Math.max(1, context.travellers)) : undefined,
      });
      if (cities.length >= 4) break;
    }
  }
  if (!cities.length) return context.fallback;
  const budgetMillions = Number(row.budgetMillions);
  return {
    headline: headline || context.fallback.headline,
    summary: summary || context.fallback.summary,
    moods: moods.length ? moods : context.fallback.moods,
    cities,
    days: selectedDays,
    budgetMillions: context.budgetMillions ?? (Number.isFinite(budgetMillions) && budgetMillions > 0 ? Math.round(budgetMillions) : null),
    source: "ai",
  };
}

export { drawQuestions };
