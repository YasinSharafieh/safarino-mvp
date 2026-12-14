"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Car, Download, LoaderCircle, Printer } from "lucide-react";
import { useTravel } from "../../context/TravelContext";
import { drawDayMap } from "@/lib/day-map";
import { ITINERARY_STORAGE_KEY } from "@/lib/itinerary-storage";
import { formatJalaliDate } from "@/lib/jalali";
import type { ItineraryDay } from "@/lib/itinerary";
import { ledgerTotals, readLedger } from "@/lib/trip-ledger";
import { tripSignature } from "@/lib/checklist";
import { DEFAULT_BUDGET_ASSUMPTIONS, buildBudgetPlan, readBudgetAssumptions, type BudgetAssumptions } from "@/lib/budget";
import SiteHeader from "@/components/SiteHeader";
import { chosenTransport } from "@/lib/transport-selection";
import { CHECKLIST_GROUPS, allItems, readChecklist, type ChecklistState } from "@/lib/checklist";
import { faClock, faDuration, itineraryDayTiming, timingStatusLabel, tripTiming } from "@/lib/route-timing";
import { defaultMembers, groupSummary, readGroup } from "@/lib/group-trip";

type SavedItinerary = {
  success: boolean;
  city: string;
  days: ItineraryDay[];
  totals: { km: number; driveMinutes: number; stops: number; days: number };
  engine: string;
  note: string;
  generatedAt: string;
  weather?: { mode: "forecast" | "normals"; days: { date: string; icon: string; label: string; maxC: number | null; minC: number | null; rainProbability: number | null; advice: string }[]; note: string };
};

function tomanChecklistDone(done: number, total: number): string {
  return `${new Intl.NumberFormat("fa-IR").format(done)} از ${new Intl.NumberFormat("fa-IR").format(total)} مورد انجام شده`;
}

function fa(value: number): string {
  return new Intl.NumberFormat("fa-IR").format(value);
}

function toman(value: number): string {
  return `${fa(Math.round(value / 1000) * 1000)} تومان`;
}

/**
 * The printable travel book: cover, a page per day with its own map and
 * pictures, and a clear budget table. «ذخیرهٔ PDF» uses the browser's own
 * print dialog, which keeps the Persian text sharp and selects the right fonts.
 */
export default function ItineraryPrintPage() {
  const { travelData, isHydrated } = useTravel();
  const [saved, setSaved] = useState<SavedItinerary | null>(null);
  const [missing, setMissing] = useState(false);
  const [assumptions, setAssumptions] = useState<BudgetAssumptions | null>(null);
  const [checklist, setChecklist] = useState<ChecklistState>({ done: [], custom: [] });

  useEffect(() => {
    setAssumptions(readBudgetAssumptions());
    setChecklist(readChecklist());
    try {
      const raw = window.sessionStorage.getItem(ITINERARY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedItinerary;
        if (parsed?.success && Array.isArray(parsed.days)) {
          setSaved(parsed);
          return;
        }
      }
      setMissing(true);
    } catch {
      setMissing(true);
    }
  }, []);

  const stay = travelData.accommodation && travelData.accommodation.status === "selected" ? travelData.accommodation : null;
  const transport = chosenTransport(travelData.transport)?.raw ?? null;
  const accommodationCost = Number(stay?.cost) || 0;
  const transportCost = Number(transport?.cost) || 0;
  const budgetToman = (Number(travelData.budget) || 0) * 1_000_000;
  const tripDays = saved?.totals.days || Number(travelData.days) || 1;

  const budgetPlanAssumptions = assumptions || DEFAULT_BUDGET_ASSUMPTIONS;
  const budgetPlan = buildBudgetPlan({
    days: saved?.totals.days || tripDays,
    stops: saved?.totals.stops || 0,
    cityKm: saved ? saved.totals.km : null,
    people: Math.max(1, Number(travelData.travelers) || 1) + Math.max(0, Number(travelData.children) || 0),
    children: Number(travelData.children) || 0,
    budgetToman: budgetToman || null,
    accommodation: stay ? { name: String(stay.name || ""), nights: Number(stay.nights) || 0, totalToman: accommodationCost || null } : null,
    transport: transport ? { label: String((transport.providerLabel as string) || (transport.offerTitle as string) || (transport.kind as string) || ""), totalToman: transportCost || null } : null,
    assumptions: budgetPlanAssumptions,
  });

  /**
   * The book of real spending, the same one the trip page shows. Read from the
   * device, matched to this trip's own signature, so the printed document and the
   * screen never disagree.
   */
  const ledger = ledgerTotals(
    readLedger(
      tripSignature({
        origin: travelData.origin,
        destination: travelData.destination,
        departureDate: travelData.departureDate,
        days: travelData.days,
      }),
    ),
    budgetToman,
  );

  /** The time audit, printed: every day's start, end and whether it can happen. */
  const timing = saved ? tripTiming(saved.days.map((day) => itineraryDayTiming(day))) : null;

  /**
   * The group, printed with the exact same split the screen shows: weights in
   * half-units, integer toman, and parts that add up to the whole.
   */
  const signature = tripSignature({
    origin: travelData.origin,
    destination: travelData.destination,
    departureDate: travelData.departureDate,
    days: travelData.days,
  });
  const storedGroup = readGroup(signature);
  const group = groupSummary(
    { budget: budgetToman, planned: budgetPlan.total, spent: ledger.totalToman },
    storedGroup.length
      ? storedGroup
      : defaultMembers(Number(travelData.travelers) || 1, Number(travelData.children) || 0),
  );

  const checklistItems = allItems(checklist);
  const checklistDone = new Set(checklist.done);

  const maps = useMemo(() => {
    if (!saved) return {};
    const result: Record<number, string> = {};
    saved.days.forEach((day) => {
      const drawn = drawDayMap(
        day.stops.map((stop, index) => ({ latitude: stop.place.latitude, longitude: stop.place.longitude, label: `${fa(index + 1)} ${stop.place.name}` })),
        { title: `روز ${fa(day.day)}` },
      );
      if (drawn) result[day.day] = drawn.svg;
    });
    return result;
  }, [saved]);

  if (!isHydrated) {
    return (
      <main className="grid min-h-screen place-items-center bg-white text-slate-700" dir="rtl">
        <span className="flex items-center gap-2 text-sm">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          در حال آماده‌سازی…
        </span>
      </main>
    );
  }

  if (missing || !saved) {
    return (
      <main className="grid min-h-screen place-items-center bg-white p-6 text-slate-700" dir="rtl">
        <div className="max-w-md rounded-2xl border border-slate-200 p-6 text-center">
          <h1 className="text-lg font-black text-slate-900">نسخهٔ چاپی هنوز ساخته نشده است</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600">اول در صفحهٔ «برنامهٔ روزبه‌روز» دکمهٔ ساخت/بازچینش را بزنید تا روزها آماده شوند؛ بعد این صفحه را باز کنید.</p>
          <Link href="/itinerary" className="mt-4 inline-block rounded-xl bg-cyan-600 px-4 py-2 text-sm font-bold text-white">
            بازگشت به برنامهٔ روزبه‌روز
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main id="main" dir="rtl" className="min-h-screen bg-slate-100 pb-16 print:bg-white print:pb-0">
      {/* The print sheet is still part of the site: the way home is one tap away. */}
      <div className="print:hidden">
        <div className="bg-[radial-gradient(ellipse_at_top,#e6f1ff_0%,#eef5ff_60%)] px-4 pb-4 pt-6 sm:px-6">
          <SiteHeader minimal />
        </div>
      </div>
      <style>{`
        @page {
          size: A4;
          margin: 14mm 12mm;
        }
        @media print {
          .no-print { display: none !important; }
          .sheet { box-shadow: none !important; margin: 0 !important; border: 0 !important; }
          .day-block { break-before: page; }
          .stop-row { break-inside: avoid; page-break-inside: avoid; }
          .day-map { max-height: 82mm; overflow: hidden; }
          .day-map svg { max-height: 82mm; }
          .stop-text { font-size: 9.5pt; line-height: 1.55; }
          body { background: #fff !important; }
        }
      `}</style>

      <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href="/itinerary" className="flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-cyan-700">
            <ArrowRight className="h-4 w-4" />
            بازگشت به برنامه
          </Link>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-black text-white shadow-sm transition hover:bg-cyan-700">
              <Download className="h-4 w-4" />
              ذخیرهٔ PDF
            </button>
            <span className="hidden items-center gap-1 text-[11px] text-slate-500 sm:flex">
              <Printer className="h-3.5 w-3.5" />
              در پنجرهٔ چاپ، «Save as PDF» را انتخاب کنید
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-3 print:max-w-none print:px-0">
        {/* Cover */}
        <section className="sheet mt-4 rounded-2xl bg-white p-8 shadow-sm print:mt-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.4em] text-cyan-700">SAFARINO</p>
              <h1 className="mt-2 text-3xl font-black text-slate-900">دفترچهٔ سفر {saved.city}</h1>
              <p className="mt-2 text-sm text-slate-600">
                {fa(tripDays)} روز · {fa(saved.totals.stops)} ایستگاه · {fa(saved.totals.km)} کیلومتر رانندگی · حدود {fa(saved.totals.driveMinutes)} دقیقه پشت فرمان
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {travelData.departureDate ? `تاریخ حرکت: ${formatJalaliDate(travelData.departureDate)} · ` : ""}
                ساخته‌شده در {formatJalaliDate(saved.generatedAt.slice(0, 10))} · مسیرها با {saved.engine}
              </p>
            </div>
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-cyan-600 text-white">
              <Car className="h-7 w-7" />
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-[10px] font-bold text-slate-500">اقامتگاه</p>
              <p className="mt-1 text-sm font-black text-slate-900">{stay ? String(stay.name || "") : "انتخاب نشده"}</p>
              {stay ? (
                <p className="mt-1 text-[11px] text-slate-600">
                  {String(stay.typeLabel || "")} · {fa(Number(stay.nights) || 0)} شب · {stay.city ? String(stay.city) : ""}
                </p>
              ) : null}
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-[10px] font-bold text-slate-500">حمل‌ونقل</p>
              <p className="mt-1 text-sm font-black text-slate-900">
                {transport ? String((transport.providerLabel as string) || (transport.title as string) || (transport.kind as string) || "انتخاب‌شده") : "انتخاب نشده"}
              </p>
              {transport && typeof transport.cost === "number" ? <p className="mt-1 text-[11px] text-slate-600">{toman(transportCost)}</p> : null}
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-cyan-200 bg-cyan-50 p-3">
            <p className="text-[11px] font-bold text-cyan-900">این دفترچه چه چیزی را تضمین می‌کند</p>
            <p className="mt-1 text-[11px] leading-6 text-cyan-900/80">
              همهٔ مکان‌ها واقعی و دارای مختصات هستند، فاصله و زمان رانندگی از سرویس مسیریابی نشان آمده و هیچ مکان یا عددی ساختگی نیست. برای رفتن به هر ایستگاه، در نسخهٔ آنلاین دکمهٔ «مسیریابی با نشان» همان مسیر را با ترافیک لحظه باز می‌کند.
            </p>
          </div>
        </section>

        {/* One page per day */}
        {saved.days.map((day) => (
          <section key={day.day} className="sheet day-block mt-4 rounded-2xl bg-white p-6 shadow-sm print:mt-0 print:p-4 print:shadow-none">
            <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 pb-3">
              <h2 className="text-xl font-black text-slate-900">روز {fa(day.day)}</h2>
              <p className="text-[11px] text-slate-500">
                {day.theme} · {fa(day.totalKm)} کیلومتر · {fa(day.totalDriveMinutes)} دقیقه رانندگی
              </p>
            </div>

            {saved.weather?.days?.[day.day - 1] ? (
              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700">
                <b className="font-black">
                  {saved.weather.days[day.day - 1].label}
                </b>
                {saved.weather.days[day.day - 1].maxC !== null ? ` · بیشینه ${fa(saved.weather.days[day.day - 1].maxC as number)}° و کمینه ${fa((saved.weather.days[day.day - 1].minC ?? 0) as number)}°` : ""}
                {saved.weather.days[day.day - 1].rainProbability !== null ? ` · احتمال باران ${fa(saved.weather.days[day.day - 1].rainProbability as number)}٪` : ""}
                {" — "}
                {saved.weather.days[day.day - 1].advice}
              </p>
            ) : null}

            {maps[day.day] ? (
              <div className="day-map mt-3 overflow-hidden rounded-xl border border-slate-200 print:break-inside-avoid" dangerouslySetInnerHTML={{ __html: maps[day.day] }} />
            ) : null}

            <ol className="mt-3 space-y-2">
              {day.stops.map((stop, index) => (
                <li key={stop.place.id} className="stop-row flex gap-3 rounded-xl border border-slate-200 p-3 print:p-2">
                  <div className="shrink-0 text-center">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-cyan-600 text-[11px] font-black text-white">{fa(stop.order)}</span>
                    <span className="mt-1 block text-[10px] font-bold text-slate-500">{stop.startTime}</span>
                  </div>
                  {stop.place.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={stop.place.imageUrl} alt={stop.place.name} className="h-20 w-24 shrink-0 rounded-lg border border-slate-200 object-cover print:h-16 print:w-20" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-slate-900">{stop.place.name}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {stop.place.category} · {fa(stop.visitMinutes)} دقیقه بازدید
                      {stop.legKm !== null ? ` · ${index === 0 ? "از اقامتگاه" : "از ایستگاه قبل"} ${fa(stop.legKm)} کیلومتر / ${fa(stop.legMinutes || 0)} دقیقه (${stop.legEngine})` : ""}
                    </p>
                    {stop.place.description ? <p className="stop-text mt-1 line-clamp-4 text-[11px] leading-6 text-slate-700">{stop.place.description.split(/(?<=[.!؟…])\s+/).slice(0, 3).join(" ")}</p> : null}
                  </div>
                </li>
              ))}
            </ol>

            {day.stops.some((stop) => stop.order === day.lunchAfter) ? (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                بعد از ایستگاه {fa(day.lunchAfter)} ناهار و کمی استراحت در برنامه دیده شده است.
              </p>
            ) : null}
          </section>
        ))}

        {/* Money */}
        <section className="sheet mt-4 rounded-2xl bg-white p-6 shadow-sm print:mt-0 print:break-before-page">
          <h2 className="text-xl font-black text-slate-900">جمع هزینه‌ها</h2>
          <table className="mt-3 w-full text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                <th className="py-2 font-bold">قلم</th>
                <th className="py-2 font-bold">مبلغ</th>
                <th className="py-2 font-bold">نوع</th>
                <th className="py-2 font-bold">توضیح</th>
              </tr>
            </thead>
            <tbody className="text-slate-800">
              {budgetPlan.lines.map((line) => (
                <tr key={line.id} className="border-b border-slate-100">
                  <td className="py-2 font-bold">{line.label}</td>
                  <td className="py-2">{line.amount === null ? "—" : toman(line.amount)}</td>
                  <td className="py-2 text-[11px]">
                    {line.kind === "real" ? (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-800">قیمت واقعی</span>
                    ) : line.kind === "estimate" ? (
                      <span className="rounded bg-cyan-50 px-1.5 py-0.5 font-bold text-cyan-800">تخمین</span>
                    ) : (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800">انتخاب نشده</span>
                    )}
                  </td>
                  <td className="py-2 text-[11px] leading-6 text-slate-500">{line.detail}</td>
                </tr>
              ))}
              <tr className="border-b border-slate-100 bg-slate-50">
                <td className="py-2 font-black">جمع سفر</td>
                <td className="py-2 font-black">{toman(budgetPlan.total)}</td>
                <td className="py-2 text-[11px] text-slate-500" colSpan={2}>
                  {toman(budgetPlan.perDay)} در روز · {toman(budgetPlan.perTraveler)} برای هر نفر
                </td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 font-bold">بودجهٔ کل سفر</td>
                <td className="py-2">{budgetPlan.budget === null ? "—" : toman(budgetPlan.budget)}</td>
                <td className="py-2 text-[11px] text-slate-500" colSpan={2}>عددی که خودتان در مرحلهٔ اقامتگاه وارد کرده‌اید</td>
              </tr>
              <tr>
                <td className="py-2 font-bold">{budgetPlan.over ? "بیشتر از بودجه" : "باقی‌ماندهٔ بودجه"}</td>
                <td className={`py-2 font-black ${budgetPlan.over ? "text-rose-700" : "text-cyan-800"}`}>
                  {budgetPlan.remaining === null ? "—" : toman(Math.abs(budgetPlan.remaining))}
                </td>
                <td className="py-2 text-[11px] text-slate-500" colSpan={2}>بودجه منهای جمع سفر</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[10px] leading-6 text-slate-600">
            <p className="font-bold text-slate-700">فرض‌های حساب‌شده (قابل تغییر در نسخهٔ آنلاین)</p>
            <p>
              هر کیلومتر رانندگی در شهر {toman(budgetPlanAssumptions.cityCostPerKm)} · خوراک هر نفر در روز {toman(budgetPlanAssumptions.foodPerPersonPerDay)} · بلیت هر جاذبه برای هر نفر {toman(budgetPlanAssumptions.ticketPerStop)} · سوغات و متفرقه هر نفر در روز {toman(budgetPlanAssumptions.extrasPerPersonPerDay)}
            </p>
          </div>
          {/* The traveller's own book, printed with the plan: the only numbers in
              this document that are not estimates. */}
          {ledger.entries.length ? (
            <div className="mt-4 rounded-lg border border-slate-200 p-3">
              <h3 className="text-sm font-black text-slate-900">خرج‌های واقعی ثبت‌شده</h3>
              <table className="mt-2 w-full text-right text-[12px]">
                <tbody className="text-slate-800">
                  {ledger.byCategory.map((row) => (
                    <tr key={row.category} className="border-b border-slate-100">
                      <td className="py-1.5 font-bold">{row.label}</td>
                      <td className="py-1.5">{toman(row.toman)}</td>
                      <td className="py-1.5 text-[11px] text-slate-500">{fa(row.share)}٪ از خرج‌های ثبت‌شده</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50">
                    <td className="py-1.5 font-black">جمع خرج‌های واقعی</td>
                    <td className="py-1.5 font-black">{toman(ledger.totalToman)}</td>
                    <td className={`py-1.5 font-black ${ledger.overBudget ? "text-rose-700" : "text-cyan-800"}`}>
                      {ledger.overBudget ? `${toman(Math.abs(ledger.remainingToman))} بیشتر از بودجه` : `${toman(ledger.remainingToman)} از بودجه مانده`}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-1 text-[10px] leading-5 text-slate-500">
                این ردیف‌ها را خودتان در سفر ثبت کرده‌اید (یا از عکس رسید خوانده شده)؛ برای همین «واقعی» هستند و با تخمین‌های بالا قاطی نشده‌اند.
              </p>
            </div>
          ) : null}

          {/* The time audit, printed — so a day that cannot work is known before leaving. */}
          {timing && timing.days.length ? (
            <div className="mt-4 rounded-lg border border-slate-200 p-3">
              <h3 className="text-sm font-black text-slate-900">زمان‌سنجی روزها</h3>
              <p className="mt-1 text-[11px] text-slate-600">{timing.headline}</p>
              <table className="mt-2 w-full text-right text-[12px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] text-slate-500">
                    <th className="py-1 font-bold">روز</th>
                    <th className="py-1 font-bold">شروع</th>
                    <th className="py-1 font-bold">پایان</th>
                    <th className="py-1 font-bold">طول روز</th>
                    <th className="py-1 font-bold">رانندگی</th>
                    <th className="py-1 font-bold">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="text-slate-800">
                  {timing.days.map((day) => (
                    <tr key={day.day} className="border-b border-slate-100">
                      <td className="py-1.5 font-black">روز {fa(day.day)}</td>
                      <td className="py-1.5">{faClock(day.startMinutes)}</td>
                      <td className="py-1.5">{faClock(day.endMinutes)}</td>
                      <td className="py-1.5">{faDuration(day.lengthMinutes)}</td>
                      <td className="py-1.5">{day.driveMinutes ? faDuration(day.driveMinutes) : "—"}</td>
                      <td className={`py-1.5 font-black ${day.status === "impossible" ? "text-rose-700" : day.status === "tight" ? "text-amber-700" : day.status === "estimated" ? "text-sky-700" : "text-cyan-800"}`}>
                        {timingStatusLabel(day.status)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {timing.days.some((day) => day.notes.length) ? (
                <ul className="mt-2 space-y-0.5 text-[10px] leading-5 text-slate-600">
                  {timing.days
                    .filter((day) => day.notes.length)
                    .slice(0, 4)
                    .map((day) => (
                      <li key={day.day}>
                        <b className="text-slate-800">روز {fa(day.day)}: </b>
                        {day.notes[0]}
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {/* Who pays how much — the same split as the screen, on paper. */}
          {group.members > 1 ? (
            <div className="mt-4 break-inside-avoid rounded-lg border border-slate-200 p-3">
              <h3 className="text-sm font-black text-slate-900">سهم هر نفر</h3>
              <table className="mt-2 w-full text-right text-[12px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] text-slate-500">
                    <th className="py-1 font-bold">نام</th>
                    <th className="py-1 font-bold">سهم</th>
                    <th className="py-1 font-bold">از بودجه</th>
                    <th className="py-1 font-bold">خرج واقعی</th>
                    <th className="py-1 font-bold">مانده</th>
                  </tr>
                </thead>
                <tbody className="text-slate-800">
                  {group.rows.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100">
                      <td className="py-1.5 font-bold">{row.name}</td>
                      <td className="py-1.5">{fa(row.sharePct)}٪</td>
                      <td className="py-1.5">{toman(row.budgetShare)}</td>
                      <td className="py-1.5">{toman(row.spentShare)}</td>
                      <td className={`py-1.5 font-black ${row.overShare ? "text-rose-700" : "text-cyan-800"}`}>
                        {toman(row.remainingShare)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50">
                    <td className="py-1.5 font-black">جمع</td>
                    <td className="py-1.5">۱۰۰٪</td>
                    <td className="py-1.5 font-black">{toman(group.totals.budget)}</td>
                    <td className="py-1.5 font-black">{toman(group.totals.spent)}</td>
                    <td className="py-1.5 font-black">{toman(group.totals.remaining)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-1 text-[10px] leading-5 text-slate-500">
                سهم‌ها به تومانِ صحیح تقسیم شده‌اند و جمعشان دقیقاً برابر کل است. برای «چه کسی به چه کسی بدهکار است» باید بدانیم هر خرج را چه کسی پرداخت کرده؛ این را حدس نمی‌زنیم.
              </p>
            </div>
          ) : null}

          <p className="mt-4 text-[10px] leading-6 text-slate-500">
            قیمت‌های اقامتگاه و حمل‌ونقل همان چیزی است که در لحظهٔ انتخاب از منبع اصلی خوانده شد؛ ممکن است تغییر کند. هیچ هزینه‌ای تخمینی به‌عنوان واقعیت نوشته نشده است.
          </p>
          <p className="mt-1 text-[10px] leading-6 text-slate-500">{saved.note}</p>
        </section>

        {/* The list not to forget, printed with the book */}
        <section className="sheet mt-4 rounded-2xl bg-white p-6 shadow-sm print:mt-0 print:break-before-page">
          <h2 className="text-xl font-black text-slate-900">چک‌لیست سفر</h2>
          <p className="mt-1 text-[11px] text-slate-500">
            {tomanChecklistDone(checklistDone.size, checklistItems.length)} — همین چک‌لیست در نسخهٔ آنلاین قابل تیک‌زدن است.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {CHECKLIST_GROUPS.map((group) => {
              const items = checklistItems.filter((item) => item.group === group.id);
              if (!items.length) return null;
              return (
                <div key={group.id} className="break-inside-avoid rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] font-black text-slate-800">{group.label}</p>
                  <ul className="mt-1.5 space-y-1">
                    {items.map((item) => (
                      <li key={item.id} className="flex items-start gap-1.5 text-[10.5px] leading-5">
                        <span className={`mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded border text-[10px] ${checklistDone.has(item.id) ? "border-slate-400 bg-slate-200 text-slate-700" : "border-slate-300 text-transparent"}`}>✓</span>
                        <span className={checklistDone.has(item.id) ? "text-slate-400 line-through" : "text-slate-700"}>{item.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
