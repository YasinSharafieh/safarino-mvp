import { NextRequest, NextResponse } from "next/server";
import { siteUrl } from "../../../lib/site";
import {
  AiBudgetError,
  paidNetEnabled,
  reserveAiBudget,
  settleAiBudget,
  usageCostMicros,
} from "../../../lib/ai-budget";
import { resolveAiKey, usingUserKey } from "../../../lib/ai-key-server";
import { chainFor, modelSpec } from "../../../lib/ai-models";
import {
  assembleItinerary,
  sanitizePois,
  synchronizeBudget,
  budgetSentence,
  withoutNumbers,
  type PlanDay,
  type PlanPoi,
} from "../../../lib/plan-itinerary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The free tier can be slow or rate-limited; two models at 15s each stays inside
// this budget, and a failure now falls back to the deterministic local plan
// instead of hanging until the platform kills the function (observed 504 at 48s).
export const maxDuration = 45;

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const PRIMARY_MODEL = process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash-lite";
const FALLBACK_MODEL = process.env.OPENROUTER_FALLBACK_MODEL || "mistralai/ministral-8b-2512";
const MAX_OUTPUT_TOKENS = 1400;

type TravelInput = {
  origin: string;
  destination: string;
  budget: number;
  days: number;
  travelers: number;
  transport: unknown;
  accommodation: unknown;
  preferences: string[];
  pois: PlanPoi[];
  /** Places the traveller explicitly added on the plan page, in their own order. */
  chosenPlaceIds: string[];
  /** Arrival hour of the chosen ticket, so day one starts at a real time. */
  arrivalTime: string | null;
};

function cleanText(value: unknown, fallback: string, maxLength = 300): string {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : fallback;
}

function cleanNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function parseInput(body: unknown): TravelInput | null {
  if (!body || typeof body !== "object") return null;
  const input = body as Record<string, unknown>;
  const origin = cleanText(input.origin, "", 80);
  const destination = cleanText(input.destination, "", 80);
  if (!origin || !destination) return null;

  const preferences = Array.isArray(input.preferences)
    ? input.preferences.filter((item): item is string => typeof item === "string").slice(0, 10)
    : typeof input.preferences === "string"
      ? input.preferences.split(/[،,]/).map((item) => item.trim()).filter(Boolean).slice(0, 10)
      : [];

  return {
    origin,
    destination,
    budget: cleanNumber(input.budget, 15_000_000, 1_000_000, 1_000_000_000),
    days: Math.round(cleanNumber(input.days, 3, 1, 10)),
    travelers: Math.round(cleanNumber(input.travelers, 2, 1, 20)),
    transport: input.transport ?? null,
    accommodation: input.accommodation ?? input.hotel ?? null,
    preferences: preferences.map((item) => item.slice(0, 80)),
    pois: sanitizePois(input.pois),
    chosenPlaceIds: Array.isArray(input.chosenPlaceIds)
      ? input.chosenPlaceIds.filter((item): item is string => typeof item === "string").slice(0, 40)
      : [],
    arrivalTime: /^\d{1,2}:\d{2}$/.test(String(input.arrivalTime || "")) ? String(input.arrivalTime) : null,
  };
}

function jsonPrompt(input: TravelInput): string {
  const poiList = input.pois.map((poi) => `${poi.id} :: ${poi.name} :: ${poi.category}`).join("\n");
  return `برای سفر زیر یک برنامه عملی و دقیق به فارسی بساز.
اطلاعات سفر: ${JSON.stringify({ ...input, pois: input.pois.map((poi) => poi.id) })}
فهرست جاذبه‌های واقعی مقصد (شناسه :: نام :: دسته):
${poiList || "برای این مقصد جاذبه‌ای در دسترس نیست"}
قوانین:
- پاسخ فقط یک شیء JSON معتبر و بدون Markdown باشد.
- برنامه برای ${input.days} روز و دقیقاً ساعت‌به‌ساعت باشد: هر فعالیت یک ساعت مشخص (HH:MM) داشته باشد و زمان‌ها پشت سر هم و منطقی باشند (بازدید ۶۰ تا ۹۰ دقیقه، ناهار حدود ۱۳:۰۰، شام حدود ۲۰:۳۰، جابه‌جایی بین دو مکان ۱۵ تا ۴۵ دقیقه).
- روز اول از ساعت رسیدن مسافر شروع شود: رسیدن → رفتن به اقامتگاه (حدود ۳۰ تا ۶۰ دقیقه) → تحویل اتاق و استراحت کوتاه → اولین بازدید نزدیک اقامتگاه. روزهای بعد از ۰۸:۳۰ شروع شوند.
- جاذبه‌ها را بر اساس نزدیکی به هم در یک روز بچین تا رفت‌وآمد واقعی باشد؛ هر روز حداکثر سه بازدید اصلی.
- برای هر فعالیت توضیح بنویس که چه کاری انجام می‌دهد و چرا این ساعت (مثلاً «خلوت‌تر است» یا «نزدیک ناهار»).
- هزینه‌ها به تومان، واقع‌گرایانه و مجموعشان حداکثر بودجه کاربر باشد.
- هزینه حمل‌ونقل و اقامت ورودی را در تحلیل بودجه لحاظ کن.
- نوع هر فعالیت فقط یکی از sightseeing، food، transport، rest یا activity باشد.
- هر فعالیت sightseeing باید فقط از فهرست جاذبه‌های بالا انتخاب شود و کلید "poiId" آن دقیقاً همان شناسه باشد. هیچ مکان، جاذبه، موزه یا رستورانی که در این فهرست نیست از خودت نساز.
- اگر فهرست «مکان‌های انتخابی کاربر» خالی نیست، فقط همان‌ها را در برنامه بچین و هیچ جای دیگری از این فهرست را اضافه نکن.
- مکان‌های انتخابی کاربر (به ترتیب اهمیت): ${input.chosenPlaceIds.join("، ") || "خودت از فهرست انتخاب کن"}
- ساعت رسیدن مسافر به مقصد: ${input.arrivalTime || "مشخص نیست"} — روز اول باید از همین ساعت یا بعد از آن شروع شود.
- اگر شمار جاذبه‌ها کمتر از روزهای سفر است، روز را با استراحت، غذای محلی و پیاده‌روی در همان محله‌ها پر کن، نه با مکان ساختگی.
ساختار دقیق خروجی:
{
  "budgetAnalysis": {
    "totalBudget": number,
    "transport": number,
    "accommodation": number,
    "food": number,
    "activities": number,
    "remaining": number,
    "summary": "string"
  },
  "days": [{
    "day": number,
    "title": "string",
    "items": [{
      "time": "HH:MM",
      "title": "string",
      "description": "string",
      "type": "sightseeing | food | transport | rest | activity",
      "poiId": "شناسه جاذبه از فهرست (فقط برای sightseeing)"
    }]
  }],
  "recommendations": {
    "weather": "string",
    "clothing": "string",
    "restaurants": ["string"],
    "costSaving": ["string"]
  }
}`;
}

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

function normalizePlan(raw: unknown, input: TravelInput) {
  if (!raw || typeof raw !== "object") throw new Error("AI response has no plan object");
  const root = raw as Record<string, unknown>;
  const budget = (root.budgetAnalysis ?? {}) as Record<string, unknown>;
  const recommendations = (root.recommendations ?? {}) as Record<string, unknown>;
  const rawDays = Array.isArray(root.days) ? root.days : [];
  if (!rawDays.length) throw new Error("AI response has no daily schedule");

  const draftDays: PlanDay[] = rawDays.slice(0, input.days).map((rawDay, dayIndex) => {
    const day = (rawDay ?? {}) as Record<string, unknown>;
    const rawItems = Array.isArray(day.items) ? day.items : [];
    return {
      day: dayIndex + 1,
      title: cleanText(day.title, `روز ${dayIndex + 1} در ${input.destination}`, 120),
      items: rawItems.slice(0, 14).map((rawItem) => {
        const item = (rawItem ?? {}) as Record<string, unknown>;
        const allowedTypes = ["sightseeing", "food", "transport", "rest", "activity"] as const;
        const type = allowedTypes.includes(String(item.type) as typeof allowedTypes[number]) ? String(item.type) as typeof allowedTypes[number] : "activity";
        return {
          time: cleanText(item.time, "۱۰:۰۰", 10),
          title: cleanText(item.title, "گشت‌وگذار", 140),
          description: cleanText(item.description, "زمان آزاد برای لذت بردن از سفر", 500),
          type,
          poiId: typeof item.poiId === "string" ? item.poiId.slice(0, 120) : undefined,
        };
      }),
    };
  });

  const itinerary = assembleItinerary(draftDays, input.pois, input.days);
  const selectionCost = (value: unknown): number => {
    if (!value || typeof value !== "object") return 0;
    const record = value as Record<string, unknown>;
    if (record.status === "skipped") return 0;
    const cost = Number(record.cost);
    return Number.isFinite(cost) && cost > 0 ? Math.round(cost) : 0;
  };

  const budgetAnalysis = synchronizeBudget({
    totalBudget: cleanNumber(budget.totalBudget, input.budget, 1_000_000, 1_000_000_000),
    transportCost: selectionCost(input.transport),
    accommodationCost: selectionCost(input.accommodation),
    aiFood: cleanNumber(budget.food, 0, 0, 1_000_000_000),
    aiActivities: cleanNumber(budget.activities, 0, 0, 1_000_000_000),
    travellers:
      Math.max(1, Number(input.travelers) || 2) +
      Math.max(0, Number((input as Record<string, unknown>).children) || 0) +
      Math.max(0, Number((input as Record<string, unknown>).infants) || 0),
    days: input.days,
    city: input.destination,
  });

  const stringList = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string").slice(0, 8).map((item) => item.slice(0, 240))
      : [];

  return {
    plan: {
      budgetAnalysis: {
        ...budgetAnalysis,
        // The money sentence is computed from our own five rows; the model's
        // version is kept only when it contains no number that could be wrong.
        summary: `${budgetSentence(budgetAnalysis)} ${withoutNumbers(
          cleanText(budget.summary, "", 600),
          "این نسخه از انتخاب‌های واقعی خودت ساخته شده است.",
        )}`.trim(),
      },
      days: itinerary.days,
      recommendations: {
        weather: cleanText(recommendations.weather, "پیش از سفر پیش‌بینی هوای مقصد را بررسی کنید.", 500),
        clothing: cleanText(recommendations.clothing, "لباس راحت و کفش مناسب پیاده‌روی همراه داشته باشید.", 500),
        restaurants: stringList(recommendations.restaurants),
        costSaving: stringList(recommendations.costSaving),
      },
      poiUsage: {
        used: itinerary.usedPois,
        droppedStops: itinerary.droppedStops,
        filledStops: itinerary.filledStops,
        offered: input.pois.length,
      },
    },
  };
}

async function requestModel(model: string, input: TravelInput, apiKey: string, chargeOwner: boolean) {
  const prompt = jsonPrompt(input);
  const reservation = chargeOwner ? await reserveAiBudget(model, prompt, MAX_OUTPUT_TOKENS) : null;
  let actualMicros = 0;

  try {
    const response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": siteUrl(),
        "X-Title": "Safarino AI Travel Planner",
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: "json_object" },
        usage: { include: true },
        messages: [
          {
            role: "system",
            content: "تو یک برنامه‌ریز حرفه‌ای سفر و تحلیلگر بودجه هستی. فقط JSON معتبر و کاربردی به فارسی تولید می‌کنی. هرگز قیمت زنده، ساعت بلیت یا موجودی اقامتگاه جعل نکن.",
          },
          { role: "user", content: prompt },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) throw new Error(`OpenRouter ${model} returned ${response.status}`);
    const payload = await response.json();
    actualMicros = usageCostMicros(model, payload?.usage);
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("OpenRouter returned an empty response");

    return {
      plan: normalizePlan(extractJson(content), input).plan,
      usage: payload?.usage ?? null,
      costMicros: actualMicros,
    };
  } finally {
    if (reservation) await settleAiBudget(reservation, actualMicros);
  }
}

export async function POST(request: NextRequest) {
  let input: TravelInput | null;
  try {
    input = parseInput(await request.json());
  } catch {
    return NextResponse.json({ success: false, error: "بدنه درخواست باید JSON معتبر باشد." }, { status: 400 });
  }

  if (!input) {
    return NextResponse.json(
      { success: false, error: "مبدأ و مقصد الزامی هستند و اطلاعات سفر معتبر نیست." },
      { status: 400 },
    );
  }

  const apiKey = resolveAiKey();
  if (!apiKey) {
    return NextResponse.json(
      { success: false, error: "کلید هوش مصنوعی تنظیم نشده است." },
      { status: 503 },
    );
  }

  // The owner's consent (a monthly ceiling) is what unlocks the paid top of the
  // ladder; without it the free models are the only ones allowed, exactly as
  // before. With it, the free models still go first and the paid one is the net.
  const models = usingUserKey()
    ? Array.from(new Set([PRIMARY_MODEL, FALLBACK_MODEL]))
    : paidNetEnabled()
      ? chainFor("plan").models
      : chainFor("plan").models.filter((model) => modelSpec(model)?.free);
  let lastError = "Unknown AI provider error";

  for (const model of models) {
    try {
      const result = await requestModel(model, input, apiKey, !usingUserKey());
      return NextResponse.json({
        success: true,
        plan: result.plan,
        meta: {
          model,
          generatedAt: new Date().toISOString(),
          usage: result.usage,
          costUsd: result.costMicros / 1_000_000,
        },
      });
    } catch (error) {
      if (error instanceof AiBudgetError) {
        return NextResponse.json(
          { success: false, error: error.publicMessage },
          { status: error.status },
        );
      }
      lastError = error instanceof Error ? error.message : lastError;
    }
  }

  const isTimeout = lastError.toLowerCase().includes("timeout");
  return NextResponse.json(
    {
      success: false,
      error: isTimeout ? "پاسخ سرویس هوش مصنوعی زمان‌بر شد؛ دوباره تلاش کنید." : "سرویس هوش مصنوعی موقتاً در دسترس نیست.",
    },
    { status: isTimeout ? 504 : 502 },
  );
}
