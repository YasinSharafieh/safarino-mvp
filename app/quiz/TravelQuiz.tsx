"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import JalaliRangeCalendar from "@/components/JalaliRangeCalendar";
import { addDaysToIso, formatJalaliDate, toPersianDigits, todayIso } from "@/lib/jalali";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Compass,
  Compass as CompassIcon,
  Heart,
  Home,
  Landmark,
  MapPin,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Sun,
  Utensils,
  Waves,
  Mountain,
  Moon,
  Hotel,
  Banknote,
  Baby,
  Minus,
  Plus,
  User,
  PartyPopper,
  AlarmClock,
  ListChecks,
  Coffee,
  Shuffle,
  Store,
  Trees,
  BedDouble,
  Flower2,
  Crown,
  Snowflake,
  ThermometerSun,
  CloudSun,
  Footprints,
  Building2,
  Mic,
  Square,
  Wand2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import TravelSteps from "@/components/TravelSteps";
import { useTravel } from "../context/TravelContext";
import SiteHeader from "@/components/SiteHeader";
import ArchetypeCard from "@/components/ArchetypeCard";
import {
  describeTrip,
  preferredModeFromText,
  preferredTransportMode,
  scoreAnswers,
  suggestCities,
  type CitySuggestion,
  type QuizAnswers,
  type QuizQuestion,
} from "@/lib/start-flow";
import { drawQuizSet } from "@/lib/quiz-sets";
import { orderedTravelCities } from "@/lib/start-flow";
import { detectBrowserCity } from "@/lib/visitor-city";
import CityCombobox from "@/components/CityCombobox";
import BrandMark from "@/components/BrandMark";
import { findCity } from "@/lib/discover";
import type { AiAnalysis } from "@/lib/quiz-ai";

/** Every option in the pool gets its own picture-free glyph. */
const ICONS: Record<string, LucideIcon> = {
  slow: Coffee,
  early: AlarmClock,
  plan: ListChecks,
  free: Shuffle,
  alone: User,
  couple: Heart,
  family: Baby,
  friends: PartyPopper,
  history: Landmark,
  sea: Waves,
  green: Trees,
  desert: Moon,
  low: Banknote,
  mid: Banknote,
  high: Banknote,
  vip: Crown,
  cold: Snowflake,
  mild: Flower2,
  warm: Sun,
  any: ThermometerSun,
  museum: Landmark,
  bazaar: Store,
  park: Footprints,
  food: Utensils,
  simple: BedDouble,
  boutique: Home,
  hotel: Hotel,
  resort: Waves,
  love: Building2,
  ok: CloudSun,
  quiet: Trees,
  escape: Mountain,
};

const FALLBACK_ICON = CompassIcon;

const faNumber = (value: number) => new Intl.NumberFormat("fa-IR").format(value);

function isoIn(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The «suggest me a place» door.
 *
 * Three to five questions are drawn fresh from a rotating pool, so the quiz is
 * never the same twice. The answers only decide *which Iranian cities fit* —
 * the traveller still sees the reason and can pick a different one.
 */
export default function TravelQuiz() {
  const router = useRouter();
  const { travelData, setTravelData } = useTravel();
  const [round, setRound] = useState(0);
  // The questions are drawn in the browser only: the pre-rendered HTML cannot
  // contain one particular random set, so nothing is drawn until hydration.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  /**
   * Ten questions, one whole curated set.
   *
   * Twenty sets live in the bank; every attempt draws one at random (never the
   * same as the last). The model may reword the prompts, but the options, the
   * weights and the plain-language reads stay the ones Safarino wrote.
   */
  /** Every Iranian city the origin field can offer, same list as the form uses. */
  const originCities = useMemo(() => orderedTravelCities(), []);

  useEffect(() => {
    if (!ready || originAsked.current) return;
    originAsked.current = true;
    // A city the traveller already chose (here or in an earlier step) is never
    // overwritten by a guess from the device.
    if (travelData.origin && travelData.origin !== "تهران") {
      setOriginCity(travelData.origin);
      return;
    }
    let cancelled = false;
    detectBrowserCity().then((detected) => {
      if (cancelled || !detected) return;
      setOriginCity(detected);
      setOriginNote(`از موقعیت مکانی‌ات خوانده شد: ${detected}`);
      setTravelData((current) => ({ ...current, origin: detected }));
    });
    return () => {
      cancelled = true;
    };
    // Only the first hydration run should ask the device.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [questionSource, setQuestionSource] = useState<"ai" | "local" | "">("");
  /** The set drawn this round, shown above the questions and sent to the API. */
  const [setInfo, setSetInfo] = useState<{ id: string; title: string; intro: string } | null>(null);
  const currentSetId = useRef<string>("");
  /** Once the traveller has tapped an answer, the set on screen must not change. */
  const touched = useRef(false);
  const [analysis, setAnalysis] = useState<AiAnalysis | null>(null);
  const [analysing, setAnalysing] = useState(false);
  /**
   * «مبدأ را از لوکیشن بگیر، ولی قابل تغییر باشد.»
   *
   * The trip context starts on تهران for everybody, so a traveller in رشت was
   * being offered trips *from Tehran*. The origin is now asked of the browser
   * once, silently, and written into the shared trip when a city is recognised
   * — and it stays a field the traveller can change, because a phone's location
   * is where you are, not always where you leave from.
   */
  const [originCity, setOriginCity] = useState<string>(() => travelData.origin || "");
  const [originNote, setOriginNote] = useState<string>("");
  const originAsked = useRef(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    touched.current = false;
    // One whole set out of twenty, never the same one twice in a row. Its ten
    // questions, options, weights and plain-language reads are shown as written.
    const drawn = drawQuizSet(Math.random, currentSetId.current);
    currentSetId.current = drawn.id;
    setSetInfo({ id: drawn.id, title: drawn.title, intro: drawn.intro });
    setQuestions(drawn.questions);
    setQuestionSource("local");
    setAnswers({});
    setStep(0);
    setShowResult(false);
    const people = Math.max(1, (travelData.travelers || 2) + (travelData.children || 0));
    fetch("/api/quiz/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ setId: drawn.id, origin: originCity || travelData.origin || "", travellers: people, token: `${Date.now()}-${round}` }),
    })
      .then((response) => response.json())
      .then((data: { success?: boolean; questions?: QuizQuestion[]; source?: "ai" | "local" }) => {
        if (cancelled || touched.current) return;
        const fresh = Array.isArray(data.questions) ? data.questions : [];
        if (fresh.length < 10) return;
        setQuestions(fresh);
        setQuestionSource(data.source || "local");
      })
      .catch(() => {
        // The curated set is already on screen; nothing to report.
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, round]);

  const totalQuestions = questions.length || 10;
  /** The index of the closing budget step, right after the last question. */
  const moneyStep = questions.length;
  const [step, setStep] = useState(0);
  const [showResult, setShowResult] = useState(false);
  /** The closing step that is *always* asked: the money and the length. */
  const [budgetMillions, setBudgetMillions] = useState<number>(() => Math.max(3, Math.round(Number(travelData.budget) || 20)));
  const [days, setDays] = useState<number>(() => Math.max(2, Math.round(Number(travelData.days) || 3)));
  /** How many people the one budget has to cover — it decides the share of each. */
  const [adults, setAdults] = useState<number>(() => Math.min(6, Math.max(1, Math.round(Number(travelData.travelers) || 1))));
  const [kids, setKids] = useState<number>(() => Math.min(5, Math.max(0, Math.round(Number(travelData.children) || 0))));
  /** The dates are asked here, so no step later has to invent them. */
  const [departureDate, setDepartureDate] = useState<string>(() => travelData.departureDate || "");
  const [returnDate, setReturnDate] = useState<string>(() => travelData.returnDate || "");
  const [roundTrip, setRoundTrip] = useState<boolean>(true);
  const [direction, setDirection] = useState(1);
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [chosen, setChosen] = useState<string>("");
  /** The second door: describe the trip in your own words instead of answering. */
  const [mode, setMode] = useState<"quiz" | "text" | "voice">("quiz");
  /** Voice input: the browser listens, we only paste the words it heard. */
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);
  const [description, setDescription] = useState("");
  const [textNote, setTextNote] = useState("");
  const [described, setDescribed] = useState<{ summary: string; words: string[]; days: number | null } | null>(null);

  const resultVisible = ready && showResult;
  const onMoneyStep = !resultVisible && step === moneyStep;
  const question = questions[Math.min(step, Math.max(questions.length - 1, 0))];
  const selectedOption = question ? answers[question.key] : undefined;
  const quizResult = useMemo(() => scoreAnswers(questions, answers), [questions, answers]);
  const result = useMemo(() => {
    if (described) {
      const describedResult = describeTrip(description);
      if (describedResult) return describedResult.result;
    }
    return quizResult;
  }, [described, description, quizResult]);
  /** The number typed on the closing step wins over anything remembered earlier. */
  /** The trip length follows the calendar the moment both dates exist. */
  useEffect(() => {
    if (!departureDate || !returnDate) return;
    const from = Date.parse(`${departureDate}T00:00:00Z`);
    const to = Date.parse(`${returnDate}T00:00:00Z`);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return;
    const nights = Math.round((to - from) / 86_400_000);
    setDays(Math.min(14, Math.max(1, nights)));
  }, [departureDate, returnDate]);

  /** The closing step always opens with real dates on the calendar, never blank. */
  useEffect(() => {
    if (!onMoneyStep) return;
    // An old trip remembered on this device may carry a date that already
    // passed; it is replaced rather than shown on the calendar as history.
    if (departureDate && departureDate >= todayIso()) return;
    const base = addDaysToIso(todayIso(), 1);
    setDepartureDate(base);
    if (roundTrip && (!returnDate || returnDate <= base)) setReturnDate(addDaysToIso(base, Math.max(1, days)));
    // Only fills an empty or expired calendar; the traveller's own date always wins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onMoneyStep, departureDate]);

  const setTripDays = (value: number) => {
    setDays(value);
    // Always count from a day that is still ahead: a trip length chosen today
    // must not drag an expired start date back onto the calendar.
    const base = departureDate && departureDate >= todayIso() ? departureDate : addDaysToIso(todayIso(), 1);
    setDepartureDate(base);
    setReturnDate(addDaysToIso(base, Math.max(1, value)));
  };

  const peopleCount = Math.max(1, adults + kids);
  const perPersonToman = Math.round((budgetMillions * 1_000_000) / peopleCount);
  const perPersonMillions = perPersonToman / 1_000_000;
  /**
   * «اول چند شهر پیش‌فرض نشان نده که بعد عوض شود.»
   *
   * The result screen used to render the local engine's cities at once and
   * replace them when the model answered — the traveller read one list, then a
   * different one. While an answer is on its way the screen now waits and says
   * so; a list is only ever shown once, and it is the one the traveller keeps.
   */
  const waitingForAnalysis = resultVisible && analysing && !analysis?.cities?.length;
  const suggestions: CitySuggestion[] = useMemo(() => {
    if (waitingForAnalysis) return [];
    if (analysis?.cities?.length) {
      return analysis.cities.slice(0, 4).map((city) => {
        const profile = findCity(city.name);
        return {
          name: city.name,
          province: profile?.province || "",
          tagline: profile?.tagline || "",
          days: analysis.days || profile?.suggestedDays || 3,
          bestSeason: profile?.bestSeason || "",
          reason: city.reason || profile?.tagline || "",
          score: 0,
          estimatedToman: city.estimatedToman,
          overBudget: Boolean(city.estimatedToman && city.estimatedToman > budgetMillions * 1_000_000),
        };
      });
    }
    // Six cities, ranked by the taste read from their own words — the quiz and
    // the written/voice description go through the very same engine.
    return suggestCities(result, { limit: 6, budgetMillions, travellers: peopleCount, matchedWords: described?.words || [] });
  }, [analysis, budgetMillions, described, peopleCount, result, waitingForAnalysis]);
  const progress = resultVisible ? 100 : Math.min(99, ((step + 1) / (totalQuestions + 1)) * 100);

  const goNext = () => {
    if (resultVisible) return;
    if (step === moneyStep) {
      setDirection(1);
      setShowResult(true);
      return;
    }
    if (!selectedOption) return;
    setDirection(1);
    if (step >= questions.length - 1) setStep(moneyStep);
    else setStep(step + 1);
  };

  const goBack = () => {
    if (resultVisible) {
      setDirection(-1);
      setShowResult(false);
      setStep(moneyStep);
      return;
    }
    if (step === 0) return;
    setDirection(-1);
    setStep(Math.max(step - 1, 0));
  };

  const restart = () => {
    setDescribed(null);
    setDescription("");
    setTextNote("");
    setAnswers({});
    setChosen("");
    setStep(0);
    setShowResult(false);
    setAnalysis(null);
    setDirection(-1);
    setRound((value) => value + 1);
  };

  type RecognitionLike = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
    onerror: ((event: { error?: string }) => void) | null;
    onend: (() => void) | null;
  };

  /** Real listening, in the browser; the words land in the same box the typing mode uses. */
  const startVoice = () => {
    const scope = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
    const Constructor = scope.SpeechRecognition || scope.webkitSpeechRecognition;
    if (!Constructor) {
      setVoiceNote("مرورگر تو ضبط صدا را پشتیبانی نمی‌کند؛ همان متن را در حالت «خودم می‌نویسم» بنویس.");
      return;
    }
    try {
      const recognition = new Constructor();
      recognition.lang = "fa-IR";
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        let heard = "";
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          heard += ` ${event.results[index][0]?.transcript || ""}`;
        }
        if (heard.trim()) setDescription((current) => `${current} ${heard}`.trim().slice(0, 400));
      };
      recognition.onerror = (event) => {
        setVoiceNote(event.error === "not-allowed" ? "اجازهٔ میکروفن داده نشد؛ از حالت نوشتن استفاده کن." : "صدا را نشنیدم؛ یک بار دیگر امتحان کن.");
        setListening(false);
      };
      recognition.onend = () => setListening(false);
      recognition.start();
      recognitionRef.current = recognition;
      setVoiceNote("");
      setListening(true);
    } catch {
      setVoiceNote("شروع شنیدن ممکن نشد؛ همان متن را بنویس.");
    }
  };

  const stopVoice = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  };

  /** Reads the traveller's own words; never invents a preference that is not there. */
  const applyDescription = () => {
    const parsed = describeTrip(description);
    if (!parsed) {
      setTextNote("در نوشته‌ات نشانه‌ای از سلیقه پیدا نکردم. یک کلمه از این‌ها را اضافه کن: دریا، کوه، کویر، تاریخ، جنگل، کافه، زیارت. تعداد روز و بودجه را هم می‌توانی بنویسی (مثلاً «۴ روز، ۲۰ میلیون»).");
      return;
    }
    setTextNote("");
    // The free-text path asks the same closing questions (money, people, dates)
    // before it shows anything — no trip is planned without a date and a budget.
    if (parsed.result.days && parsed.result.days > 0) setDays(Math.min(14, Math.max(1, parsed.result.days)));
    setStep(moneyStep);
    setDirection(1);
    setDescribed({
      summary: parsed.result.summary,
      words: parsed.matchedWords,
      days: parsed.result.days,
    });
  };

  /** Reads the answers: the model first, the local engine as the floor. */
  const runAnalysis = useCallback(() => {
    setAnalysing(true);
    const payload = {
      setId: currentSetId.current,
      origin: originCity || travelData.origin || "",
      travellers: peopleCount,
      days,
      budgetMillions,
      freeText: described ? description : "",
      questions: questions.map((question) => ({
        key: question.key,
        prompt: question.prompt,
        options: question.options.map((option) => option.id),
      })),
      answers,
    };
    fetch("/api/quiz/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify(payload),
    })
      .then((response) => response.json())
      .then((data: { success?: boolean; analysis?: AiAnalysis }) => {
        if (data.analysis?.cities?.length) setAnalysis(data.analysis);
      })
      .catch(() => {
        // The local result is already on screen.
      })
      .finally(() => setAnalysing(false));
  }, [answers, budgetMillions, days, description, described, originCity, peopleCount, questions, travelData.origin]);

  useEffect(() => {
    if (!resultVisible) return;
    runAnalysis();
    // Once per result screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultVisible]);

  /**
   * «جوابی که به سؤال قبلی داده شده، جواب این سؤال نیست.»
   *
   * On the closing step the traveller can still change the budget, the party,
   * the days and the dates. Each of those changes what the model should say,
   * so the previous analysis is dropped and asked again — otherwise the list on
   * screen described a trip they had already changed.
   */
  useEffect(() => {
    if (!resultVisible) return;
    setAnalysis(null);
    runAnalysis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetMillions, days, adults, kids, description]);

  /** A date remembered on this device is only reused when it is still ahead. */
  const current_departure_is_valid = (iso: string) => Boolean(iso) && iso >= todayIso();

  const startTrip = (suggestion: CitySuggestion) => {
    // The traveller's own numbers win: the budget they typed and the days they
    // chose are what every later step spends.
    const tripDays = Math.max(1, days || suggestion.days || 3);
    /**
     * Everything the traveller just set travels with them.
     *
     * The budget, the party, the dates and the length of the trip are the same
     * numbers they typed on this screen — the transport step, the room step,
     * the plan and the PDF must open on exactly these, not on a default. Only a
     * missing or expired date is filled, and it is filled with a day that can
     * still be bought (tomorrow at the earliest).
     */
    const base =
      departureDate && departureDate >= todayIso()
        ? departureDate
        : current_departure_is_valid(travelData.departureDate)
          ? travelData.departureDate
          : addDaysToIso(todayIso(), 1);
    const back =
      roundTrip && returnDate && returnDate > base ? returnDate : addDaysToIso(base, tripDays);
    setTravelData((current) => ({
      ...current,
      destination: suggestion.name,
      days: tripDays,
      departureDate: base,
      returnDate: back,
      budget: budgetMillions,
      travelers: adults,
      children: kids,
      tripStyle: result.headline,
      quizResult: suggestion.name,
      quizAnswers: answers,
      // Answers first; when the traveller wrote freely, their own words decide.
      preferredMode: preferredTransportMode(questions, answers) || preferredModeFromText(description),
      // The taste is kept for the plan page: when nothing is picked, the days
      // are suggested from exactly this.
      tasteMoods: result.moods.slice(0, 3).map((entry) => entry.mood),
      quizStep: questions.length,
    }));
    router.push("/transport");
  };

  return (
    <MotionConfig reducedMotion="user">
      <main id="main" dir="rtl" className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
        <div className="pointer-events-none absolute inset-0 -z-10">
          {/* The sky is a token, not a colour: at night this page is navy like every
              other one instead of staying a sheet of daylight. */}
          <div className="absolute inset-0 page-sky" />
          <div className="absolute inset-0 grid-lines opacity-60" />
          <div className="aurora">
            <span className="-top-20 right-0 h-80 w-80 animate-float bg-teal-500/30" />
            <span className="left-0 top-1/3 h-72 w-72 animate-float bg-sky-500/20 [animation-delay:1.5s]" />
          </div>
        </div>

        <SiteHeader />

        <TravelSteps current={1} />

        <section className="mx-auto max-w-3xl pb-8 pt-8 sm:pt-10">
          <div className="mb-6 text-center">
            <span className="chip border-cyan-500/30 bg-cyan-50 !text-cyan-700">
              <Sparkles className="h-3.5 w-3.5" />
              پیشنهاد مقصد ایرانی در چند ثانیه
            </span>
            <h1 className="mt-4 text-2xl font-black leading-tight text-slate-900 sm:text-4xl">
              سفر بعدی‌ات <span className="gradient-text">چه حالی</span> دارد؟
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-[11.5px] leading-7 text-slate-600 sm:text-sm">
              ده سؤال کوتاه — هر دور یکی از بیست مجموعهٔ سفرینو، به‌صورت تصادفی — و در پایان بودجه، تعداد نفرات، تاریخ رفت و برگشت و طول سفر؛ تا شهر مناسب را در ایران پیدا کنیم.
            </p>
            {questionSource === "ai" ? (
              <p className="mt-2 text-[10.5px] text-emerald-600/80">سؤال‌های این دور مخصوص همین سفر نوشته شدند؛ دور بعدی سؤال‌های دیگری دارد.</p>
            ) : null}
          </div>

          {/* سه راه ورود: سؤال کوتاه، نوشتن با کلمات خودت، یا گفتن با صدا. */}
          <div className="mb-3 grid gap-2 rounded-2xl border border-slate-900/10 bg-white/70 p-1.5 sm:grid-cols-3">
            {[
              {
                id: "quiz" as const,
                title: "چند سؤال کوتاه",
                subtitle: "۱۰ سؤال تازه، هر دور یک مجموعهٔ متفاوت",
                icon: <Sparkles className="h-3.5 w-3.5" />,
                active: "bg-cyan-100 text-cyan-800 shadow-glow",
              },
              {
                id: "text" as const,
                title: "خودم می‌نویسم",
                subtitle: "حال‌وهوای سفر را با کلمات خودت بنویس",
                icon: <Wand2 className="h-3.5 w-3.5" />,
                active: "bg-teal-400/20 text-teal-700 shadow-warm",
              },
              {
                id: "voice" as const,
                title: "با صدا می‌گویم",
                subtitle: "دستیار صوتی می‌شنود و همان متن را می‌سازد",
                icon: <Mic className="h-3.5 w-3.5" />,
                active: "bg-cyan-600/20 text-cyan-800 shadow-glow",
              },
            ].map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setMode(entry.id)}
                aria-pressed={mode === entry.id}
                className={`rounded-xl px-3 py-2.5 text-right transition ${mode === entry.id ? entry.active : "text-slate-600 hover:text-slate-900"}`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-extrabold">
                  {entry.icon}
                  {entry.title}
                </span>
                <span className="mt-0.5 block text-[10px] font-medium leading-5 opacity-80">{entry.subtitle}</span>
              </button>
            ))}
          </div>

          {mode === "voice" && !described ? (
            <div className="glass mb-3 p-4 sm:p-6">
              <h2 className="text-sm font-black text-slate-900">با صدایت بگو چه سفری می‌خواهی</h2>
              <p className="mt-1.5 text-[10.5px] leading-6 text-slate-600">
                مثلاً: «چهار روز کنار دریا، با همسرم، حدود بیست میلیون». مرورگر خودت گوش می‌دهد؛ هیچ صدایی جایی فرستاده نمی‌شود.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (listening ? stopVoice() : startVoice())}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[11px] font-black transition ${
                    listening ? "bg-rose-600 text-white" : "btn-primary !px-4 !py-2.5 text-[11px]"
                  }`}
                >
                  {listening ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {listening ? "بس است، تمام" : "شروع شنیدن"}
                </button>
                {description ? (
                  <button type="button" onClick={applyDescription} className="btn-primary !px-4 !py-2.5 text-[11px]">
                    <Sparkles className="h-3.5 w-3.5" />
                    پیشنهاد مقصد را ببین
                  </button>
                ) : null}
              </div>
              <p className="mt-3 min-h-[3rem] rounded-xl border border-slate-900/10 bg-slate-50 p-3 text-[11.5px] leading-7 text-slate-800">
                {description || (listening ? "گوش می‌دهم…" : "چیزی که می‌گویی همین‌جا نوشته می‌شود.")}
              </p>
              {voiceNote ? <p className="mt-2 text-[10px] leading-6 text-amber-700">{voiceNote}</p> : null}
            </div>
          ) : mode === "text" && !described ? (
            <div className="glass mb-3 p-4 sm:p-6">
              <h2 className="text-sm font-black text-slate-900">حال‌وهوای سفرت را بنویس</h2>
              <p className="mt-1.5 text-[10.5px] leading-6 text-slate-600">
                مثلاً: «دلم می‌خواهد چند روز کنار دریا باشم، صبح‌ها پیاده‌روی کنم و شب کافه برویم؛ ۴ روز و حدود ۲۰ میلیون.»
                فقط کلمه‌هایی که واقعاً نوشته‌ای ملاک است.
              </p>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value.slice(0, 400))}
                rows={4}
                aria-label="توصیف سفر با کلمات خودت"
                placeholder="چند روز، با چند نفر، چه حالی، چه چیزی را دوست داری…"
                className="mt-3 w-full resize-none rounded-xl border border-slate-900/10 bg-slate-50 p-3 text-[11.5px] leading-7 text-slate-800 outline-none placeholder:text-slate-500 focus:border-cyan-500/50"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500">{new Intl.NumberFormat("fa-IR").format(description.length)} از ۴۰۰ نویسه</span>
                <button type="button" onClick={applyDescription} className="btn-primary !px-4 !py-2.5 text-[11px]">
                  <Sparkles className="h-3.5 w-3.5" />
                  پیشنهاد مقصد را ببین
                </button>
              </div>
              {textNote ? (
                <p className="mt-2 rounded-xl border border-amber-300/25 bg-amber-300/10 p-2.5 text-[10px] leading-6 text-amber-700">{textNote}</p>
              ) : null}
            </div>
          ) : null}

          <div className="glass overflow-hidden p-4 shadow-card sm:p-7">
            <div className="mb-5">
              <div className="mb-2.5 flex items-center justify-between gap-3 text-[10.5px] text-slate-600">
                <span aria-live="polite">
                  {resultVisible ? "نتیجه آماده است" : onMoneyStep ? "آخرین قدم · بودجه، نفرات، تاریخ و طول سفر" : `سؤال ${faNumber(step + 1)} از ${faNumber(totalQuestions)}`}
                </span>
                <b className="text-cyan-700">{faNumber(Math.round(progress))}٪</b>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-label="پیشرفت کوییز"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <motion.div
                  className="h-full rounded-full bg-gradient-to-l from-cyan-300 via-sky-400 to-cyan-400"
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                />
              </div>
            </div>

            <AnimatePresence mode="wait" custom={direction}>
              {(mode === "text" || mode === "voice") && !described ? (
                <motion.div key="text-mode" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center">
                  <p className="text-[11px] leading-7 text-slate-600">
                    {mode === "voice"
                      ? "دکمهٔ «شروع شنیدن» را بزن و سفرت را بگو؛ بعد «پیشنهاد مقصد را ببین»."
                      : "متن بالا را بنویس و «پیشنهاد مقصد را ببین» را بزن؛ یا از دکمهٔ «چند سؤال کوتاه» استفاده کن."}
                  </p>
                </motion.div>
              ) : !ready || !question ? (
                <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2.5">
                  <div className="mx-auto h-6 w-56 animate-pulse rounded-full bg-white/10" />
                  <div className="mx-auto h-4 w-40 animate-pulse rounded-full bg-white/5" />
                  <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                    {Array.from({ length: 4 }).map((_, index) => (
                      <div key={index} className="h-16 animate-pulse rounded-2xl bg-white/5" />
                    ))}
                  </div>
                </motion.div>
              ) : onMoneyStep ? (
                <motion.div
                  key="money-step"
                  custom={direction}
                  initial={{ opacity: 0, x: direction * 30 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction * -30 }}
                  transition={{ duration: 0.25 }}
                >
                  <div className="text-center">
                    <span className="chip border-turquoise-400/30 bg-turquoise-400/10 !text-turquoise-800">
                      <Banknote className="h-3.5 w-3.5" />
                      همیشه پرسیده می‌شود
                    </span>
                    <h2 className="mt-3 text-lg font-extrabold leading-8 text-slate-900 sm:text-xl">بودجه، نفرات، تاریخ و طول سفرت چقدر است؟</h2>
                    <p className="mt-1.5 text-[11px] leading-6 text-slate-600">
                      این چهار چیز پای همهٔ پیشنهادهاست: بودجه بین همه تقسیم می‌شود، بلیت و اقامت برای همین تعداد حساب می‌شود، تاریخ بلیت را واقعی می‌کند و شهرها با سهم هر نفر سنجیده می‌شوند.
                    </p>
                  </div>

                  {/*
                    «مبدأ را از لوکیشن بگیر، ولی بگذار عوضش کند.»
                    Where you are is not always where you leave from: the field
                    arrives filled with the city the device reported, and it is a
                    real searchable list of Iranian cities, not a text box.
                  */}
                  <div className="mt-5 rounded-2xl border border-slate-900/10 bg-slate-50 p-4">
                    <CityCombobox
                      label="از کجا حرکت می‌کنی؟"
                      value={originCity}
                      cities={originCities}
                      placeholder="مثلاً تهران، رشت، مشهد"
                      onChange={(item) => {
                        setOriginCity(item.name);
                        setOriginNote("");
                        setTravelData((current) => ({ ...current, origin: item.name }));
                      }}
                    />
                    <p className="mt-2 text-[10.5px] leading-6 text-slate-500">
                      {originNote
                        ? `${originNote} — اگر از شهر دیگری حرکت می‌کنی، همین‌جا عوضش کن.`
                        : "همهٔ پیشنهادها و بلیت‌ها از همین شهر حساب می‌شوند؛ اگر از جای دیگری حرکت می‌کنی عوضش کن."}
                    </p>
                  </div>

                  <div className="mt-4 rounded-2xl border border-slate-900/10 bg-slate-50 p-4">
                    <label className="block">
                      <span className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                        <span>بودجهٔ کل سفر (برای همهٔ نفرات)</span>
                        <b className="text-cyan-700">{faNumber(budgetMillions)} میلیون تومان</b>
                      </span>
                      <span className="mt-2 flex items-center gap-2 rounded-xl border border-slate-900/10 bg-white px-3 py-2 focus-within:border-cyan-500/60">
                        <input
                          dir="rtl"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9٠-٩۰-۹]*"
                          value={toPersianDigits(budgetMillions)}
                          onChange={(event) => {
                            /**
                             * «رقم فارسی، همان‌طور که در بقیهٔ صفحه نوشته می‌شود.»
                             *
                             * The budget box was a number input, so it printed Latin
                             * digits in the middle of a Persian sentence — the one
                             * Latin number on a page of Persian ones. A text field
                             * shows and reads Persian digits, while accepting whatever
                             * the phone's keyboard produces (both digit sets) and
                             * storing a plain number underneath.
                             */
                            const raw = event.target.value.replace(/[^0-9٠-٩۰-۹]/g, "");
                            const latin = raw.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
                              .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
                            const next = Number(latin);
                            setBudgetMillions(Number.isFinite(next) && next > 0 ? Math.min(300, Math.max(3, Math.round(next))) : 3);
                          }}
                          aria-label="بودجهٔ کل سفر به میلیون تومان"
                          className="w-24 bg-transparent text-center text-base font-black text-slate-900 outline-none"
                        />
                        <span className="text-[10px] text-slate-500">میلیون تومان</span>
                        <input
                          type="range"
                          min={5}
                          max={120}
                          step={1}
                          value={Math.min(120, budgetMillions)}
                          onChange={(event) => setBudgetMillions(Number(event.target.value))}
                          className="mr-auto w-full max-w-[180px] cursor-pointer accent-cyan-400"
                          aria-label="تنظیم بودجه"
                        />
                      </span>
                    </label>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {[10, 15, 20, 30, 45, 70].map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          onClick={() => setBudgetMillions(amount)}
                          aria-pressed={budgetMillions === amount}
                          className={`rounded-full border px-3 py-1 text-[10.5px] font-bold transition ${
                            budgetMillions === amount ? "border-cyan-500/50 bg-cyan-50 text-cyan-800" : "border-slate-900/10 bg-white text-slate-700 hover:border-cyan-400/40 hover:bg-cyan-50"
                          }`}
                        >
                          {faNumber(amount)} میلیون
                        </button>
                      ))}
                    </div>

                    <div className="mt-5 border-t border-slate-900/10 pt-4">
                      <span className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                        <span>چند نفر می‌روید؟</span>
                        <b className="text-cyan-700">{faNumber(peopleCount)} نفر</b>
                      </span>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div className="flex items-center justify-between rounded-xl border border-slate-900/10 bg-slate-50 px-3 py-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700"><User className="h-3.5 w-3.5 text-cyan-700" />بزرگسال</span>
                          <span className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAdults((value) => Math.max(1, value - 1))}
                              disabled={adults <= 1}
                              aria-label="یک بزرگسال کمتر"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-900/10 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <b className="w-6 text-center text-sm font-black text-slate-900">{faNumber(adults)}</b>
                            <button
                              type="button"
                              onClick={() => setAdults((value) => Math.min(6, value + 1))}
                              disabled={adults >= 6}
                              aria-label="یک بزرگسال بیشتر"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-900/10 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-xl border border-slate-900/10 bg-slate-50 px-3 py-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700"><Baby className="h-3.5 w-3.5 text-turquoise-700" />کودک</span>
                          <span className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setKids((value) => Math.max(0, value - 1))}
                              disabled={kids <= 0}
                              aria-label="یک کودک کمتر"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-900/10 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <b className="w-6 text-center text-sm font-black text-slate-900">{faNumber(kids)}</b>
                            <button
                              type="button"
                              onClick={() => setKids((value) => Math.min(5, value + 1))}
                              disabled={kids >= 5}
                              aria-label="یک کودک بیشتر"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-900/10 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 flex flex-wrap items-baseline gap-1.5 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.06] px-3 py-2 text-[10.5px] leading-6 text-cyan-800">
                        <span>سهم هر نفر از این بودجه:</span>
                        <b className="text-[13px] font-black text-cyan-700">{faNumber(Math.round(perPersonMillions * 10) / 10)} میلیون تومان</b>
                        <span className="text-slate-500">({faNumber(perPersonToman)} تومان) — شهرها با همین سهم سنجیده می‌شوند.</span>
                      </p>
                    </div>

                    <div className="mt-5 border-t border-slate-900/10 pt-4">
                      <span className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                        <span>چند روز می‌خواهی بمانی؟</span>
                        <b className="text-cyan-700">{faNumber(days)} روز · {faNumber(Math.max(1, days - 1))} شب</b>
                      </span>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[2, 3, 4, 5, 7, 10].map((amount) => (
                          <button
                            key={amount}
                            type="button"
                            onClick={() => setTripDays(amount)}
                            aria-pressed={days === amount}
                            className={`rounded-full border px-3 py-1 text-[10.5px] font-bold transition ${
                              days === amount ? "border-teal-400/60 bg-teal-50 text-teal-800" : "border-slate-900/10 bg-white text-slate-700 hover:border-teal-400/40 hover:bg-teal-50"
                            }`}
                          >
                            {faNumber(amount)} روز
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-[10.5px] leading-6 text-slate-500">
                        با این عددها، سهم غذا و رفت‌وآمد روزانه هم حساب می‌شود تا پیشنهاد از بودجهٔ واقعی بیرون نزند.
                      </p>
                    </div>

                    <div className="mt-5 border-t border-slate-900/10 pt-4">
                      <span className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                        <span>تاریخ رفت و برگشت</span>
                        <b className="text-cyan-700">
                          {departureDate ? formatJalaliDate(departureDate) : "انتخاب نشده"}
                          {roundTrip && returnDate ? ` تا ${formatJalaliDate(returnDate)}` : roundTrip ? "" : " · یک‌طرفه"}
                        </b>
                      </span>
                      <p className="mt-1 text-[10.5px] leading-6 text-slate-500">
                        همان تقویم بلیت: حرکت را بزن، برگشت خودکار چند روز بعد پر می‌شود؛ با کلیک روی برگشت می‌توانی عوضش کنی. بلیت در مرحلهٔ بعد دقیقاً برای همین تاریخ‌ها جست‌وجو می‌شود.
                      </p>
                      <div className="relative z-30 mt-2 max-w-lg">
                        <JalaliRangeCalendar
                          departureDate={departureDate}
                          returnDate={returnDate}
                          roundTrip={roundTrip}
                          onRoundTripChange={(value) => {
                            setRoundTrip(value);
                            if (!value) {
                              setReturnDate("");
                              return;
                            }
                            const base = departureDate || addDaysToIso(todayIso(), 7);
                            setDepartureDate(base);
                            setReturnDate(addDaysToIso(base, Math.max(1, days)));
                          }}
                          onChange={(field, value) => {
                            if (field === "departureDate") {
                              setDepartureDate(value);
                              if (roundTrip && value) setReturnDate(addDaysToIso(value, Math.max(1, days)));
                              return;
                            }
                            setReturnDate(value);
                          }}
                        />
                      </div>
                      {!departureDate ? (
                        <p className="mt-2 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2 text-[10px] leading-6 text-amber-700">
                          تاریخ حرکت را از تقویم انتخاب کن؛ بدون تاریخ، بلیت را نمی‌توان واقعی جست‌وجو کرد.
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-900/10 pt-4">
                    <button type="button" onClick={goBack} className="btn-ghost !px-3.5 !py-2 text-[11px]">
                      <ArrowRight className="h-3.5 w-3.5" />
                      قبلی
                    </button>
                    <button type="button" onClick={goNext} className="btn-primary !px-4 !py-2.5 text-[11px]">
                      دیدن پیشنهادها
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ) : !resultVisible ? (
                <motion.div
                  key={question.key}
                  custom={direction}
                  initial={{ opacity: 0, x: direction * 30 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction * -30 }}
                  transition={{ duration: 0.25 }}
                >
                  {setInfo ? (
                    <div className="mb-3 text-center">
                      <span className="chip border-cyan-500/30 bg-cyan-50 !text-cyan-700">
                        <ListChecks className="h-3 w-3" />
                        {setInfo.title}
                      </span>
                      <p className="mx-auto mt-1.5 max-w-lg text-[10.5px] leading-6 text-slate-500">{setInfo.intro}</p>
                    </div>
                  ) : null}
                  <div className="text-center">
                    <h2 className="text-lg font-extrabold leading-8 text-slate-900 sm:text-xl">{question.prompt}</h2>
                    <p className="mt-1.5 text-[11px] leading-6 text-slate-600">{question.aside}</p>
                  </div>

                  <div className="mt-5 grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label={question.prompt}>
                    {question.options.map((option) => {
                      const Icon = ICONS[option.id] || FALLBACK_ICON;
                      const isSelected = selectedOption === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => {
                            touched.current = true;
                            setAnswers((current) => ({ ...current, [question.key]: option.id }));
                          }}
                          className={`group relative flex items-start gap-2.5 rounded-2xl border p-3.5 text-right outline-none transition focus-visible:ring-2 focus-visible:ring-cyan-300/70 ${
                            isSelected
                              ? "border-cyan-600/50 bg-cyan-50 shadow-glow"
                              : "border-slate-900/10 bg-white hover:-translate-y-0.5 hover:border-cyan-400/50 hover:bg-cyan-50"
                          }`}
                        >
                          <span
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition ${
                              isSelected
                                ? "border-cyan-500/30 bg-cyan-100 text-cyan-700"
                                : "border-slate-900/10 bg-slate-50 text-slate-600 group-hover:text-cyan-700"
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <b className="block text-[12px] font-bold leading-6 text-slate-800">{option.label}</b>
                            {option.hint ? (
                              <span className="mt-0.5 block text-[10px] text-slate-500">{option.hint}</span>
                            ) : null}
                            {isSelected && option.reveals ? (
                              <span className="mt-1.5 block rounded-lg border border-cyan-300/20 bg-cyan-300/[0.07] px-2 py-1 text-[10.5px] leading-5 text-cyan-800">
                                {option.reveals}
                              </span>
                            ) : null}
                          </span>
                          <span
                            className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border transition ${
                              isSelected ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-900/20 text-transparent"
                            }`}
                            aria-hidden="true"
                          >
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-900/10 pt-4">
                    <button
                      type="button"
                      onClick={goBack}
                      disabled={step === 0}
                      className="btn-ghost !px-3.5 !py-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      قبلی
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      disabled={!selectedOption}
                      className="btn-primary !px-4 !py-2.5 text-[11px] disabled:cursor-not-allowed disabled:!bg-slate-400 disabled:!shadow-none"
                    >
                      {step === questions.length - 1 ? "دیدن پیشنهادها" : "سؤال بعدی"}
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="result"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                  aria-live="polite"
                >
                  <div className="text-center">
                    <span className="chip border-emerald-400/25 bg-emerald-400/10 !text-emerald-700">
                      <Sparkles className="h-3.5 w-3.5" />
                      سلیقهٔ سفرت مشخص شد
                    </span>
                    <h2 className="gradient-text mt-4 text-xl font-black sm:text-2xl">{analysis?.headline || result.headline}</h2>
                    <p className="mx-auto mt-2.5 max-w-xl text-[11px] leading-7 text-slate-300 sm:text-xs">{analysis?.summary || result.summary}</p>
                    <div className="mt-4 text-right">
                      <ArchetypeCard
                        moods={result.moods.slice(0, 3).map((entry) => entry.mood)}
                        budgetMillions={budgetMillions}
                        people={peopleCount}
                        days={Math.max(1, days || 3)}
                        children={kids}
                        mode={preferredTransportMode(questions, answers) || preferredModeFromText(description)}
                      />
                    </div>
                    {analysing ? (
                      <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-50 px-2.5 py-1 text-[10.5px] text-cyan-800">
                        <LoaderCircle className="h-3 w-3 animate-spin" />
                        پاسخ‌ها خوانده می‌شود؛ داشتیم شهرها را با بودجه‌ات می‌سنجیدیم…
                      </p>
                    ) : null}
                    {/*
                      «مبدأ کجاست؟» باید روی نتیجه هم پیدا باشد.
                      The result screen names the cities but never said where the
                      traveller sets out from, so a suggestion read as if it came
                      from nowhere — and the next page had to guess. It is stated
                      here, with the same control that changes it.
                    */}
                    {originCity ? (
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] text-slate-600">
                        <span>از</span>
                        <b className="font-black text-slate-900">{originCity}</b>
                        <span>راه می‌افتی؛</span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowResult(false);
                            setStep(moneyStep);
                          }}
                          className="rounded-full border border-cyan-500/30 bg-white px-2.5 py-1 text-[10.5px] font-bold text-cyan-800 transition hover:border-cyan-500/60 hover:bg-cyan-50"
                        >
                          تغییر مبدأ
                        </button>
                      </div>
                    ) : null}
                    {described ? (
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                        <span className="text-[10.5px] text-slate-500">از نوشتهٔ خودت:</span>
                        {described.words.slice(0, 8).map((word) => (
                          <span key={word} className="rounded-full border border-teal-400/30 bg-teal-400/10 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                            {word}
                          </span>
                        ))}
                        {described.days ? (
                          <span className="rounded-full border border-cyan-500/30 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-800">
                            {faNumber(described.days)} روز
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-5 space-y-2">
                    {waitingForAnalysis ? (
                      /*
                        «تا وقتی جواب آماده نیست، شهری پیش‌فرض نشان نده.»
                        The screen used to show the local engine's cities and then
                        swap them for the model's — two answers to one question.
                        Now it waits, and the wait has the brand on it.
                      */
                      <div className="rounded-3xl border border-cyan-500/20 bg-gradient-to-b from-cyan-50 to-white px-5 py-8 text-center">
                        <div className="relative mx-auto grid h-24 w-24 place-items-center">
                          <span className="absolute inset-0 animate-ping rounded-full bg-cyan-400/15" />
                          <span className="absolute inset-2 animate-pulse rounded-full border border-cyan-400/30" />
                          <span className="relative grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-[0_10px_30px_-12px_rgba(12,42,84,0.45)]">
                            <BrandMark size={34} />
                          </span>
                        </div>
                        <h3 className="mt-4 text-base font-black text-slate-900">داریم سلیقه‌ات را می‌خوانیم</h3>
                        <p className="mx-auto mt-2 max-w-sm text-[11.5px] leading-7 text-slate-600">
                          پاسخ‌هایت، بودجه‌ات و نوشتهٔ خودت را با هم می‌سنجیم و از میان شهرهای ایران، آن‌هایی را
                          که به تو می‌خورند انتخاب می‌کنیم. چند لحظه صبر کن — فهرست که بیاید، همان را می‌بینی.
                        </p>
                        <div className="mx-auto mt-5 flex max-w-xs flex-col gap-2">
                          {["خواندن سلیقه و روحیهٔ سفر", "سنجیدن شهرها با بودجهٔ تو", "نوشتن دلیل هر پیشنهاد"].map((line, index) => (
                            <span key={line} className="flex items-center gap-2 rounded-xl bg-white/70 px-3 py-2 text-[11px] text-slate-600">
                              <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-600" style={{ animationDelay: `${index * 180}ms` }} />
                              {line}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : suggestions.length ? (
                      suggestions.map((suggestion, index) => {
                        const isChosen = chosen === suggestion.name;
                        return (
                          <button
                            key={suggestion.name}
                            type="button"
                            onClick={() => setChosen(suggestion.name)}
                            className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-right transition ${
                              isChosen
                                ? "border-cyan-600/50 bg-cyan-50"
                                : "border-slate-900/10 bg-white hover:border-cyan-400/50 hover:bg-cyan-50"
                            }`}
                          >
                            <span
                              className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-[11px] font-black ${
                                isChosen ? "bg-cyan-300 text-slate-950" : "bg-white/5 text-cyan-700"
                              }`}
                            >
                              {faNumber(index + 1)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <b className="text-[13px] font-black text-slate-900">{suggestion.name}</b>
                                <span className="text-[10.5px] text-slate-500">{suggestion.province}</span>
                                <span className="chip !px-1.5 !py-0.5 !text-[10px]">
                                  <CalendarDays className="h-2.5 w-2.5" />
                                  {faNumber(suggestion.days)} روز
                                </span>
                                <span className="chip !px-1.5 !py-0.5 !text-[10px]">
                                  <Sun className="h-2.5 w-2.5" />
                                  {suggestion.bestSeason}
                                </span>
                              </span>
                              <span className="mt-1 block text-[10px] leading-5 text-slate-400">{suggestion.reason}</span>
                              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                                {index === 0 ? (
                                  <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black text-emerald-700">پیشنهاد من</span>
                                ) : null}
                                {suggestion.estimatedToman ? (
                                  <span className={`text-[10px] ${suggestion.overBudget ? "text-amber-600" : "text-slate-500"}`}>
                                    حدود {faNumber(Math.round(suggestion.estimatedToman / 1_000_000))} میلیون تومان برای {faNumber(peopleCount)} نفر و {faNumber(suggestion.days)} روز
                                    {suggestion.overBudget
                                      ? " · بیشتر از بودجه‌ات"
                                      : ` · سهم هر نفر ${faNumber(Math.round((suggestion.estimatedToman / peopleCount) / 1_000_000))} میلیون`}
                                  </span>
                                ) : null}
                              </span>
                            </span>
                            <span
                              className={`mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
                                isChosen ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-900/20 text-transparent"
                              }`}
                              aria-hidden="true"
                            >
                              <Check className="h-2.5 w-2.5" strokeWidth={3} />
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="rounded-xl border border-slate-900/10 bg-slate-50 p-3 text-center text-[11px] leading-6 text-slate-600">
                        با این جواب‌ها شهر قطعی پیدا نشد. یک بار دیگر با سؤال‌های تازه امتحان کن؛ یا مسیر «مقصد را می‌دانم» را انتخاب کن.
                      </p>
                    )}
                  </div>

                  <p className="mt-4 rounded-2xl border border-sky-400/15 bg-sky-400/5 p-2.5 text-center text-[10px] leading-6 text-slate-400">
                    این پیشنهادها بر اساس همان چند جواب انتخاب شده‌اند؛ قیمت و زمان واقعی در مرحلهٔ بعد از منابع زنده خوانده می‌شود.
                  </p>

                  <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-slate-900/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex gap-2">
                      <button type="button" onClick={restart} className="btn-ghost !px-3.5 !py-2.5 text-[11px]">
                        <RotateCcw className="h-3.5 w-3.5" />
                        سؤال‌های تازه
                      </button>
                      <Link href="/start/cities" className="btn-ghost !px-3.5 !py-2.5 text-[11px]">
                        <MapPin className="h-3.5 w-3.5" />
                        مقصدم را می‌دانم
                      </Link>
                    </div>
                    <button
                      type="button"
                      disabled={!chosen}
                      onClick={() => {
                        const suggestion = suggestions.find((item) => item.name === chosen);
                        if (suggestion) startTrip(suggestion);
                      }}
                      className="btn-primary !px-4 !py-2.5 text-[11px] disabled:cursor-not-allowed disabled:!bg-slate-400 disabled:!shadow-none"
                    >
                      {chosen ? `برنامه‌ریزی سفر به ${chosen}` : "یک شهر را انتخاب کن"}
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <p className="mt-4 text-center text-[10px] leading-6 text-slate-600">
            پاسخ‌ها فقط برای ساختن همین پیشنهاد پردازش می‌شوند و ذخیره نمی‌شوند؛ هیچ نام یا اطلاعات شخصی پرسیده نمی‌شود.
          </p>
        </section>
      </main>
    </MotionConfig>
  );
}
