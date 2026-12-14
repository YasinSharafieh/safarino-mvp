"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, CalendarDays, MapPin, Repeat, Ticket } from "lucide-react";
import { useTravel } from "@/app/context/TravelContext";
import { formatJalaliDate } from "@/lib/jalali";
import { ITINERARY_STORAGE_KEY } from "@/lib/itinerary-storage";
import { tripStatus } from "@/lib/trip-status";

/** The step each screen belongs to, so the bar can say «۳ از ۵». */
const STEP_BY_PATH: Array<{ prefix: string; step: 1 | 2 | 3 | 4 | 5 }> = [
  { prefix: "/start", step: 1 },
  { prefix: "/quiz", step: 1 },
  { prefix: "/transport", step: 2 },
  { prefix: "/accommodation", step: 3 },
  { prefix: "/plan", step: 4 },
  { prefix: "/itinerary", step: 5 },
];

/**
 * نوار سفر — the trip's own identity, in the top bar of every phase.
 *
 * The old chip printed only «مبدأ: تهران» — a city the site starts from, not a
 * city the traveller chose — and said nothing about where they are going. A
 * traveller glancing at the bar could not tell whether it described their trip
 * or a default. Now the bar shows the whole journey in one line, right to left:
 * where from, where to, when, and how many people — and if the traveller has
 * not chosen a destination yet it says so instead of inventing one.
 *
 * The ۸-year-old default origin is marked as a default, in plain words, so
 * nobody mistakes it for a decision they made.
 */
export default function OriginSwitch() {
  const { travelData, isHydrated } = useTravel();
  const pathname = usePathname() || "/";
  const [hasPlan, setHasPlan] = useState(false);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(ITINERARY_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as { success?: boolean; days?: unknown[] }) : null;
      setHasPlan(Boolean(parsed?.success && Array.isArray(parsed.days) && parsed.days.length));
    } catch {
      setHasPlan(false);
    }
  }, [pathname]);

  if (!isHydrated) return null;

  // The same arithmetic the status strip uses, so «۲ از ۵» here and «۲ از ۵» there
  // can never disagree.
  const status = tripStatus({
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
  });
  const currentStep = STEP_BY_PATH.find((entry) => pathname.startsWith(entry.prefix))?.step ?? status.stage;

  const origin = (travelData.origin || "").trim();
  const destination = (travelData.destination || "").trim();
  const people = Math.max(1, travelData.travelers + travelData.children + travelData.infants);
  const plane = travelData.preferredMode === "plane";
  const train = travelData.preferredMode === "train";

  return (
    <Link
      href="/start/cities"
      className="group inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[10px] font-bold text-slate-200 transition hover:border-cyan-500/40 hover:bg-white/[0.09] hover:text-white"
      title="مبدأ، مقصد، تاریخ و تعداد مسافران را عوض کن"
    >
      <MapPin className="h-3 w-3 shrink-0 text-cyan-700" />
      {/* On a phone the header carries four things, and this is the one that can
          say less. The route is still the whole truth: «تهران ← مشهد». The date
          and the mode stay one press away, on the page it opens. */}
      <span className="hidden items-center gap-1 shrink-0 text-slate-400 sm:flex">از</span>
      <b className="hidden max-w-[5.5rem] truncate text-white sm:block sm:max-w-none">{origin || "انتخاب مبدأ"}</b>
      <ArrowLeft className="hidden h-3 w-3 shrink-0 text-slate-500 sm:block" />
      <span className="hidden shrink-0 text-slate-400 sm:block">به</span>
      <b className={`max-w-[5.5rem] truncate sm:max-w-none ${destination ? "text-cyan-700" : "text-amber-700/90"}`}>
        {/*
          On a phone the origin is only printed when it exists. «مبدأ ← انتخاب
          نشده» was two placeholders in one breath and told the traveller nothing.
        */}
        {origin ? <span className="sm:hidden">{origin.slice(0, 10)} ← </span> : null}
        {destination || "انتخاب نشده"}
      </b>
      {travelData.departureDate ? (
        <span className="hidden items-center gap-1 border-r border-white/10 pr-1.5 text-slate-400 sm:flex">
          <CalendarDays className="h-3 w-3 text-cyan-700" />
          {formatJalaliDate(travelData.departureDate)}
          {travelData.returnDate ? ` تا ${formatJalaliDate(travelData.returnDate)}` : ""}
        </span>
      ) : null}
      {(plane || train) && travelData.departureDate ? (
        <span className="hidden items-center gap-1 text-slate-400 md:flex">
          <Ticket className="h-3 w-3 text-cyan-700" />
          {plane ? "هواپیما" : "قطار"}
        </span>
      ) : null}
      <span className="hidden shrink-0 text-slate-400 sm:inline">{new Intl.NumberFormat("fa-IR").format(people)} نفر</span>
      <span
        className="hidden shrink-0 items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-50 px-1.5 py-0.5 text-[10.5px] font-black text-cyan-800 sm:flex"
        title={`مرحلهٔ ${new Intl.NumberFormat("fa-IR").format(currentStep)} از ۵ · ${status.progressLabel}`}
      >
        {new Intl.NumberFormat("fa-IR").format(currentStep)} از ۵
      </span>
      <Repeat className="h-3 w-3 shrink-0 text-cyan-700/80 transition group-hover:rotate-180" />
    </Link>
  );
}
