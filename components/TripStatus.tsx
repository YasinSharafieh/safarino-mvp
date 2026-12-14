"use client";

/**
 * «وضعیت سفر» — the one-line bar that answers «کجای سفرم؟» on every screen.
 *
 * Mounted inside `SiteHeader`, so it is genuinely on every phase and reads as the
 * second line of the same object rather than as a notification floating above the
 * page. It shows what the shared trip really holds (route, date, travellers,
 * budget), how many of the five steps are done, and **one** next step.
 *
 * It is deliberately a single row: the traveller's own state should never push the
 * page down. Everything that needs a sentence instead of a word — the continue /
 * start-fresh question after a reload, the reason for the next step, what is still
 * missing — lives behind the «جزئیات» button, one tap away and one tap to close.
 * The row itself says three things and then stops: what is done («۱ از ۵»), what
 * the trip holds (the chips), and the one button that moves it forward.
 *
 * It keeps itself out of the way:
 *  - it does not exist until there is a destination;
 *  - it is hidden on the printed book, the offline reader and a shared link, where
 *    a traveller's own status would be noise or a privacy leak;
 *  - it never floats over content (no fixed positioning).
 * On the home page the trip chips are deliberately not shown: the home page is
 * where a trip is started, so a traveller who has chosen nothing yet is not greeted
 * by a row of «انتخاب نشده». The step progress stays there, and so does the next
 * step, so a returning traveller still knows where the trip stands.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  MapPin,
  Route,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useTravel } from "@/app/context/TravelContext";
import { formatJalaliDate } from "@/lib/jalali";
import { ITINERARY_STORAGE_KEY } from "@/lib/itinerary-storage";
import { tripStatus, type StatusChip } from "@/lib/trip-status";
import { verdictCopy, SESSION_KEYS } from "@/lib/trip-session";
import { useSessionVerdict, writeFlag } from "@/lib/trip-session-client";

const ICONS = {
  route: Route,
  date: CalendarDays,
  people: Users,
  budget: Wallet,
  length: CalendarDays,
} as const;

/** Screens where a traveller's own trip bar would be noise or a privacy leak. */
const HIDDEN_PREFIXES = ["/s/", "/itinerary/print", "/offline"];

export default function TripStatus({ className = "" }: { className?: string }) {
  const { travelData, isHydrated, resetTravelData } = useTravel();
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [hasPlan, setHasPlan] = useState(false);
  const [open, setOpen] = useState(false);

  // A plan is real when this device kept one — read, never assumed.
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(ITINERARY_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as { success?: boolean; days?: unknown[] }) : null;
      setHasPlan(Boolean(parsed?.success && Array.isArray(parsed.days) && parsed.days.length));
    } catch {
      setHasPlan(false);
    }
  }, [pathname]);

  const status = useMemo(
    () =>
      tripStatus({
        origin: travelData.origin,
        destination: travelData.destination,
        departureDate: travelData.departureDate,
        days: travelData.days,
        travelers: travelData.travelers,
        children: travelData.children,
        infants: travelData.infants,
        budgetMillions: travelData.budget,
        transport: travelData.transport,
        accommodation: travelData.accommodation,
        hasPlan,
        dateLabel: travelData.departureDate ? formatJalaliDate(travelData.departureDate) : null,
      }),
    [hasPlan, travelData],
  );

  /**
   * «رفرش» یا «قدم زدن داخل سایت»؟
   *
   * A traveller who reloaded the page starts over — the bar says so and offers a
   * new trip from step ۱. A traveller who only moved to the home page keeps seeing
   * the trip and the phase they stand on. The decision lives in `lib/trip-session.ts`
   * so it can be tested without a browser.
   */
  const verdict = useSessionVerdict({ hasTrip: isHydrated && status.exists, stage: status.stage });
  const [dismissed, setDismissed] = useState(false);
  /** A new screen is a new moment: a question dismissed on one page is not dismissed everywhere. */
  useEffect(() => {
    setDismissed(false);
    setOpen(false);
  }, [pathname]);
  const copy = verdictCopy(verdict, status.stage);

  if (!isHydrated || !status.exists) return null;
  if (HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;
  const isHome = pathname === "/";

  /**
   * The panel has two jobs, and they are not the same size:
   *  - after a reload it asks the one question that must be asked: continue, or
   *    start a new trip from step ۱;
   *  - on the home page, a traveller who walked here from another screen is told
   *    «داشتی این سفر را برنامه‌ریزی می‌کردی» with a way back.
   */
  const showChoice = !dismissed && (verdict === "fresh-load" || verdict === "finished" || (isHome && verdict === "resume"));

  const chips: StatusChip[] = status.chips.filter(() => !isHome);

  return (
    <div className={`mx-auto flex w-full max-w-6xl px-4 pb-2 pt-1.5 print:hidden sm:px-6 ${className}`}>
      {/* The bar hugs what it says. On the home page that is three words; on the
          phases it is the whole trip. A card stretched to the page width around
          two chips reads as a layout mistake, not as a bar. */}
      <div className="max-w-full overflow-hidden rounded-2xl border border-slate-900/[0.07] bg-white shadow-card">
        {/* One row: where the trip stands, what it holds, and the one next step. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5">
          {/* How far along the five steps are — dots, not a number to decode. */}
          <span
            className="flex shrink-0 items-center gap-1 rounded-full border border-cyan-600/25 bg-cyan-50 px-2 py-0.5 text-[10px] text-cyan-800"
            title={status.progressLabel}
          >
            {status.steps.map((step) => (
              <span
                key={step.id}
                aria-label={`${step.label}: ${step.done ? "انجام شده" : "انجام نشده"}`}
                className={`h-1.5 w-1.5 rounded-full ${step.done ? "bg-emerald-500" : "bg-slate-300"}`}
              />
            ))}
            <b className="mr-0.5 font-black">{isHome ? status.stageLabel : status.progressLabel}</b>
          </span>

          {chips.map((chip) => {
            const Icon = ICONS[chip.id];
            return (
              <span
                key={chip.id}
                title={chip.label}
                className={`hidden shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold sm:flex ${
                  chip.tone === "ok"
                    ? "border-slate-900/10 bg-slate-50 text-slate-700"
                    : "border-amber-500/30 bg-amber-50 text-amber-800"
                }`}
              >
                <Icon className="h-2.5 w-2.5 shrink-0 opacity-70" />
                <span className="opacity-60">{chip.label}:</span>
                <b className="font-black">{chip.value}</b>
              </span>
            );
          })}

          <Link
            href={status.next.href}
            className="ms-auto flex shrink-0 items-center gap-1 rounded-full bg-cyan-700 px-2.5 py-1 text-[10.5px] font-black text-white transition hover:bg-cyan-600 lg:ms-0"
          >
            {status.next.cta}
            <ArrowLeft className="h-2.5 w-2.5" />
          </Link>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? "بستن جزئیات سفر" : "جزئیات سفر"}
            title="جزئیات سفر"
            className="hidden shrink-0 items-center gap-0.5 rounded-full border border-slate-900/10 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 transition hover:border-cyan-500/40 hover:text-cyan-700 sm:flex"
          >
            جزئیات
            <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>

        {/* Everything that needs a sentence, on demand — and written so it reads
            on a 390 px phone: words wrap, buttons go full width before they go
            thin, nothing is a column of single letters. */}
        {open ? (
          <div className="grid gap-2 border-t border-slate-900/[0.07] px-2.5 py-2.5 sm:px-3">
            {showChoice && copy ? (
              <div
                className={`grid gap-2 rounded-xl border p-2.5 sm:flex sm:items-center ${
                  copy.tone === "ok" ? "border-emerald-600/25 bg-emerald-50" : "border-cyan-600/25 bg-cyan-50"
                }`}
              >
                <span className="min-w-0 sm:flex-1">
                  <b className="block text-[11px] font-black text-slate-900 sm:hidden">{copy.titleShort}</b>
                  <b className="hidden text-[11px] font-black text-slate-900 sm:block">{copy.title}</b>
                  <span className="mt-0.5 block text-[10.5px] leading-5 text-slate-600 sm:hidden">{copy.short}</span>
                  <span className="mt-0.5 hidden text-[10.5px] leading-5 text-slate-600 sm:block">{copy.body}</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {verdict === "fresh-load" ? (
                    <>
                      <Link
                        href={status.next.href}
                        className="flex shrink-0 items-center gap-1 rounded-full bg-cyan-700 px-3 py-1.5 text-[10.5px] font-black text-white transition hover:bg-cyan-600"
                        title={`برگرد به مرحلهٔ ${status.stage} از ۵`}
                      >
                        ادامهٔ همین سفر
                        <ArrowLeft className="h-2.5 w-2.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          resetTravelData();
                          writeFlag(SESSION_KEYS.startFresh, true);
                          writeFlag(SESSION_KEYS.resume, false);
                          setDismissed(true);
                          setOpen(false);
                          router.push("/start/cities");
                        }}
                        className="flex shrink-0 items-center gap-1 rounded-full border border-slate-900/10 bg-white px-3 py-1.5 text-[10.5px] font-bold text-slate-700 transition hover:border-cyan-500/40 hover:text-cyan-700"
                      >
                        سفر تازه از مرحلهٔ ۱
                      </button>
                    </>
                  ) : verdict === "resume" ? (
                    <>
                      <Link
                        href={status.next.href}
                        onClick={() => setDismissed(true)}
                        className="flex shrink-0 items-center gap-1 rounded-full bg-cyan-700 px-3 py-1.5 text-[10.5px] font-black text-white transition hover:bg-cyan-600"
                        title={`برگرد به مرحلهٔ ${status.stage} از ۵`}
                      >
                        ادامهٔ همین سفر
                        <ArrowLeft className="h-2.5 w-2.5" />
                      </Link>
                      <Link
                        href="/start/cities"
                        onClick={() => setDismissed(true)}
                        className="flex shrink-0 items-center gap-1 rounded-full border border-slate-900/10 bg-white px-3 py-1.5 text-[10.5px] font-bold text-slate-700 transition hover:border-cyan-500/40 hover:text-cyan-700"
                      >
                        سفر تازه
                      </Link>
                    </>
                  ) : (
                    <Link
                      href="/start/cities"
                      onClick={() => setDismissed(true)}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-cyan-700 px-3 py-1.5 text-[10.5px] font-black text-white transition hover:bg-cyan-600"
                    >
                      سفر تازه بساز
                      <ArrowLeft className="h-2.5 w-2.5" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDismissed(true);
                      if (verdict === "fresh-load") writeFlag(SESSION_KEYS.resume, true);
                    }}
                    aria-label="بستن این پیام"
                    className="shrink-0 rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ) : null}

            <div className="grid gap-1.5 sm:flex sm:items-start sm:justify-between sm:gap-3">
              <span className="flex min-w-0 items-start gap-1.5">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-700" />
                <span className="text-[10.5px] leading-5 text-slate-600">{status.next.why}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 sm:shrink-0">
                <span className="flex items-center gap-0.5">
                  <MapPin className="h-2.5 w-2.5" />
                  مقصد: {status.destination}
                </span>
                <span aria-hidden>·</span>
                <span>
                  {status.steps.find((step) => step.id === "stay")?.done
                    ? "اقامتگاه مشخص شده"
                    : "اقامتگاه هنوز انتخاب نشده"}
                </span>
                <span aria-hidden>·</span>
                <span>
                  {status.steps.find((step) => step.id === "ticket")?.done
                    ? "بلیت مشخص شده"
                    : "بلیت هنوز انتخاب نشده"}
                </span>
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
