"use client";

import SnapshotKeeper from "@/components/SnapshotKeeper";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  MapPin,
  Pencil,
  Ticket,
  X,
  Route,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import TravelSteps from "@/components/TravelSteps";
import CityCombobox from "@/components/CityCombobox";
import JalaliRangeCalendar from "@/components/JalaliRangeCalendar";
import PassengerSelector from "@/components/PassengerSelector";
import CarPlanner from "@/components/transport/CarPlanner";
import TicketSearch, { type TicketMode } from "@/components/transport/TicketSearch";
import ModeChooser, { MODE_OPTIONS, type TravelMode } from "@/components/transport/ModeChooser";
import { useTravel } from "../context/TravelContext";
import type { TravelData } from "../context/TravelContext";
import { citiesForTransport, resolveIranianCity } from "@/lib/iran-cities";
import { addDaysToIso, formatJalaliDate, todayIso } from "@/lib/jalali";
import { parseTripLink, type PrefilledTicket } from "@/lib/link-prefill";
import { tripCostBreakdown } from "@/lib/trip-costs";
import BudgetGauge from "@/components/BudgetGauge";
import BudgetBar from "@/components/BudgetBar";
import TripReminders from "@/components/TripReminders";
import { recordTaste } from "@/lib/taste-profile";
import { budgetGauge } from "@/lib/budget-gauge";
import {
  EMPTY_LEG_BOOK,
  LEG_LABELS,
  legBookCost,
  legBookLines,
  nightsBetween,
  reconcileLegBook,
  readLegBook,
  withLeg,
  type JourneyLeg,
  type LegBook,
  type LegSelection,
} from "@/lib/transport-legs";
import SceneBanner from "@/components/visual/SceneBanner";
import SiteHeader from "@/components/SiteHeader";
import NextStepBar from "@/components/NextStepBar";

const STORAGE_KEY = "safarino-transport-selection-v1";
const MODE_KEY = "safarino-transport-mode-v1";
const LINK_APPLIED_KEY = "safarino-transport-link-v1";

const fa = new Intl.NumberFormat("fa-IR");
const money = (value: number) => `${fa.format(Math.round(value))} تومان`;
const millions = (value: number) =>
  `${new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(value / 1_000_000)} میلیون تومان`;

type Selection = LegSelection & { vehicleId: TravelMode };

const EMPTY_SELECTION: Selection = { vehicleId: "plane", cost: 0 };

/**
 * «رفت و برگشت» دو انتخاب جدا — the provider keeps a book with two pages.
 *
 * The page used to have a single slot for «the ticket», so choosing the return
 * wrote over the outbound and the outbound looked cancelled. Now each leg is
 * stored, read and cleared on its own: the last click for *that* leg wins, and
 * the other leg is never touched.
 */
type TransportContextValue = {
  book: LegBook;
  /** The outbound (kept under the old name so every existing reader still works). */
  selection: Selection;
  /** The return leg on its own — `null` when the traveller skipped it. */
  returnSelection: LegSelection | null;
  selectVehicle: (vehicleId: TravelMode, cost: number, details?: Partial<Selection> & { leg?: JourneyLeg }) => void;
  clearLeg: (leg: JourneyLeg) => void;
  /** Seeds the book from the trip's own stored transport (one-time migration). */
  hydrateBook: (book: LegBook) => void;
  /** Replaces the book with a reconciled one (a date moved). */
  replaceBook: (book: LegBook) => void;
  isReady: boolean;
};

const TransportContext = createContext<TransportContextValue | null>(null);

function TransportProvider({ children }: { children: ReactNode }) {
  const [book, setBook] = useState<LegBook>(EMPTY_LEG_BOOK);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        // A payload from before legs existed is a single ticket; it is read as
        // the outbound and nothing is lost.
        setBook(readLegBook(JSON.parse(saved)));
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    } finally {
      setIsReady(true);
    }
  }, []);

  useEffect(() => {
    if (!isReady) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(book));
    } catch {
      // The calculator keeps working when storage is blocked.
    }
  }, [isReady, book]);

  const selectVehicle = useCallback((vehicleId: TravelMode, cost: number, details?: Partial<Selection> & { leg?: JourneyLeg }) => {
    const leg: JourneyLeg = details?.leg === "return" ? "return" : "outbound";
    const { leg: _ignored, ...rest } = details || {};
    setBook((current) =>
      withLeg(current, leg, {
        ...(rest as Partial<LegSelection>),
        vehicleId,
        cost,
      } as LegSelection),
    );
  }, []);

  const clearLeg = useCallback((leg: JourneyLeg) => {
    setBook((current) => withLeg(current, leg, null));
  }, []);

  const hydrateBook = useCallback((incoming: LegBook) => {
    setBook((current) => (current.outbound || current.return ? current : incoming));
  }, []);

  const replaceBook = useCallback((incoming: LegBook) => {
    setBook(incoming);
  }, []);

  const selection: Selection = book.outbound ? ({ ...book.outbound } as Selection) : EMPTY_SELECTION;
  const value = useMemo(
    () => ({ book, selection, returnSelection: book.return, selectVehicle, clearLeg, hydrateBook, replaceBook, isReady }),
    [book, clearLeg, hydrateBook, isReady, replaceBook, selection, selectVehicle],
  );

  return <TransportContext.Provider value={value}>{children}</TransportContext.Provider>;
}

function useTransport() {
  const context = useContext(TransportContext);
  if (!context) throw new Error("useTransport must be used inside TransportProvider");
  return context;
}

function TransportPageContent() {
  const { book, selection, returnSelection, selectVehicle, clearLeg, hydrateBook, replaceBook, isReady } = useTransport();
  const { travelData, setTravelData, isHydrated } = useTravel();

  const [mode, setMode] = useState<TravelMode | null>(null);
  const [editingTrip, setEditingTrip] = useState(false);
  const [roundTrip, setRoundTrip] = useState(false);
  /** Which of the next days really have a ticket — measured by the search below. */
  const [ticketAvailability, setTicketAvailability] = useState<Record<string, number | null>>({});
  /**
   * How many tickets each mode really has for the chosen day.
   *
   * The mode cards used to be decorative: they showed a generic line and the
   * traveller had to open each one to learn that, say, the train has nothing on
   * that date. One sweep of the chosen date, for the three public modes, puts
   * the real number on the card before the choice is made.
   */
  const [modeCounts, setModeCounts] = useState<Partial<Record<TravelMode, number | null>>>({});
  const [modeCountsLoading, setModeCountsLoading] = useState(false);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [distanceLoading, setDistanceLoading] = useState(false);
  const [distanceError, setDistanceError] = useState("");
  const [cheapest, setCheapest] = useState<Partial<Record<TicketMode, number | null>>>({});
  /** The ticket a home-page package was built from, shown as the chosen one. */
  const [packageTicket, setPackageTicket] = useState<PrefilledTicket | null>(null);

  useEffect(() => {
    if (!isHydrated) return;
    const origin = resolveIranianCity(travelData.origin)?.code;
    const destination = resolveIranianCity(travelData.destination)?.code;
    const date = travelData.departureDate;
    if (!origin || !destination || !date || origin === destination) {
      setModeCounts({});
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setModeCountsLoading(true);
      const modes: TicketMode[] = ["plane", "train", "bus"];
      Promise.all(
        modes.map(async (item) => {
          try {
            const response = await fetch("/api/providers/transport/search", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: AbortSignal.timeout(35_000),
              body: JSON.stringify({
                mode: item,
                origin,
                destination,
                date,
                adults: travelData.travelers,
                children: travelData.children,
                infants: travelData.infants,
              }),
            });
            const payload = (await response.json()) as {
              offers?: unknown[];
              providerStatuses?: { status?: string }[];
            };
            /**
             * «۰ بلیت» و «منبع پاسخ نداد» دو چیز کاملاً متفاوت‌اند.
             *
             * The card used to read only the offer list, so a provider that timed
             * out — which happens for whole modes on some days — printed «بلیتی
             * برای این تاریخ نیافتیم» about a mode nobody had actually measured.
             * A mode is only counted as empty when every provider really answered.
             */
            const statuses = Array.isArray(payload.providerStatuses) ? payload.providerStatuses : [];
            const answered = statuses.length > 0 && statuses.every((row) => row.status === "ok");
            if (!response.ok || !answered) return [item, null] as const;
            return [item, Array.isArray(payload.offers) ? payload.offers.length : 0] as const;
          } catch {
            // «پاسخ نداد» is not «صفر بلیت»: it stays unknown on the card.
            return [item, null] as const;
          }
        }),
      )
        .then((rows) => {
          if (cancelled) return;
          const next: Partial<Record<TravelMode, number | null>> = {};
          rows.forEach(([item, count]) => { next[item] = count; });
          setModeCounts(next);
        })
        .finally(() => { if (!cancelled) setModeCountsLoading(false); });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isHydrated, travelData.origin, travelData.destination, travelData.departureDate, travelData.travelers, travelData.children, travelData.infants]);

  const originCity = resolveIranianCity(travelData.origin);
  const destinationCity = resolveIranianCity(travelData.destination);
  const budget = travelData.budget * 1_000_000;
  const passengers = Math.max(1, travelData.travelers + travelData.children);
  const days = Math.max(1, travelData.days || 1);

  /* ------------------------------------- coming from a home-page package */
  // «پیشنهادهای ویژه» sends the traveller here with origin, destination, dates
  // and mode already chosen. The same context every other entry path uses is
  // filled once, so the hotel and plan steps continue with identical values.
  useEffect(() => {
    if (!isHydrated) return;
    // The exact link is remembered, not a bare flag: a *different* package
    // clicked later in the same tab must apply too, while a refresh of the same
    // link must not undo the traveller's own edits.
    let applied = false;
    try {
      applied = window.sessionStorage.getItem(LINK_APPLIED_KEY) === window.location.search;
    } catch {
      applied = false;
    }
    if (applied) return;
    const prefill = parseTripLink(window.location.search);
    if (!prefill) return;

    // A package link starts a *new* trip. Leaving the previous car trip or the
    // previous hotel in place is exactly how a traveller ends up paying for a
    // journey they did not choose, so everything trip-specific is replaced.
    const fromPackage = Boolean(prefill.ticket || prefill.packageId);
    setTravelData((current) => {
      if (!fromPackage) {
        return {
          ...current,
          ...(prefill.origin ? { origin: prefill.origin } : {}),
          ...(prefill.destination ? { destination: prefill.destination } : {}),
          ...(prefill.departureDate ? { departureDate: prefill.departureDate } : {}),
          ...(prefill.returnDate ? { returnDate: prefill.returnDate } : {}),
          ...(prefill.days ? { days: prefill.days } : {}),
          ...(prefill.travellers ? { travelers: prefill.travellers } : {}),
        };
      }
      const nights = prefill.days ? Math.max(1, prefill.days - 1) : 1;
      const travellers = prefill.travellers || current.travelers;
      const stay = prefill.stay;
      return {
        ...current,
        origin: prefill.origin || current.origin,
        destination: prefill.destination || current.destination,
        departureDate: prefill.departureDate || current.departureDate,
        returnDate: prefill.returnDate || current.returnDate,
        days: prefill.days || current.days,
        travelers: travellers,
        children: 0,
        infants: 0,
        tripStyle: "",
        quizResult: "",
        quizAnswers: {},
        quizStep: 0,
        // The room the package was built from, in the same shape the
        // accommodation step writes — so that page opens with it selected.
        accommodation: stay
          ? {
              status: "selected" as const,
              id: `pkg-${prefill.packageId || "stay"}-${stay.name}`,
              kind: "hotel" as const,
              name: stay.name,
              typeLabel: stay.typeLabel,
              cost: stay.priceTotalToman,
              pricePerNightToman: stay.pricePerNightToman,
              city: prefill.destination || current.destination,
              checkIn: prefill.departureDate || current.departureDate,
              checkOut: prefill.returnDate || current.returnDate,
              nights,
              adults: travellers,
              children: 0,
              infants: 0,
              childAges: [],
              infantAges: [],
              bookingUrl: stay.bookingUrl,
              imageUrl: stay.photo,
              provider: stay.provider,
              providerLabel: stay.providerLabel,
              fetchedAt: new Date().toISOString(),
              fromPackage: true,
            }
          : null,
        transport: null,
      };
    });

    if (prefill.ticket) {
      const travellers = prefill.travellers || travelData.travelers || 2;
      const unit = prefill.ticket.priceToman;
      selectVehicle(prefill.ticket.mode, unit * travellers, {
        unitPrice: unit,
        offerId: `pkg:${prefill.packageId || prefill.ticket.bookingUrl}`,
        offerTitle: `${prefill.ticket.operator}${prefill.ticket.service ? ` · ${prefill.ticket.service}` : ""}`,
        provider: prefill.ticket.provider,
        providerLabel: prefill.ticket.providerLabel,
        bookingUrl: prefill.ticket.bookingUrl,
        fetchedAt: new Date().toISOString(),
        date: prefill.departureDate || "",
        details: { fromPackage: true, departure: prefill.ticket.departure, arrival: prefill.ticket.arrival },
      });
      /**
       * The return is a *separate* fare, not the outbound doubled. A package that
       * carries a real return ticket writes it onto the return leg only, so a
       * round trip opens with both tickets already chosen — never one fake one.
       */
      if (prefill.returnTicket) {
        const back = prefill.returnTicket;
        selectVehicle(back.mode, back.priceToman * travellers, {
          leg: "return",
          unitPrice: back.priceToman,
          offerId: `pkg:${prefill.packageId || back.bookingUrl}:return`,
          offerTitle: `${back.operator}${back.service ? ` · ${back.service}` : ""}`,
          provider: back.provider,
          providerLabel: back.providerLabel,
          bookingUrl: back.bookingUrl,
          fetchedAt: new Date().toISOString(),
          date: prefill.returnDate || "",
          details: { fromPackage: true, departure: back.departure, arrival: back.arrival },
        });
      }
      setPackageTicket(prefill.ticket);
      setMode(prefill.ticket.mode);
    } else if (prefill.mode) {
      setMode(prefill.mode);
      /**
       * A package that names a vehicle must leave that vehicle *recorded*, not
       * only selected on this screen. Otherwise the next step (and the packing
       * list, and the plan) falls back to whatever was there before, and the
       * traveller sees the train they clicked silently turn into a plane.
       */
      const askedMode = prefill.mode;
      if (askedMode !== "car") {
        setTravelData((current) => (current.preferredMode === askedMode ? current : { ...current, preferredMode: askedMode }));
      }
    }
    if (prefill.roundTrip) setRoundTrip(true);
    try {
      window.sessionStorage.setItem(LINK_APPLIED_KEY, window.location.search);
    } catch {
      // A blocked storage only means the link is applied again on refresh.
    }
  }, [isHydrated, setTravelData]);

  /* ------------------------------------------------ restore the chosen mode */
  // Priority: the vehicle asked for in the quiz → the tab used last time.
  // A traveller who said «با قطار» in the quiz must land on the train tab.
  useEffect(() => {
    const asked = travelData.preferredMode;
    if (asked && MODE_OPTIONS.some((option) => option.id === asked)) {
      setMode(asked as TravelMode);
      return;
    }
    try {
      const saved = window.localStorage.getItem(MODE_KEY);
      if (saved && MODE_OPTIONS.some((option) => option.id === saved)) setMode(saved as TravelMode);
    } catch {
      // Ignoring a blocked storage keeps the page usable.
    }
    // Runs when the traveller's own request arrives with the saved trip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, travelData.preferredMode]);

  useEffect(() => {
    if (!mode) return;
    try {
      window.localStorage.setItem(MODE_KEY, mode);
    } catch {
      // Same here.
    }
  }, [mode]);

  /* ------------------------------------------------------------- trip dates */
  useEffect(() => {
    if (!isHydrated) return;
    if (travelData.returnDate) setRoundTrip(true);
  }, [isHydrated, travelData.returnDate]);

  /* --------------------------------------------------------- road distance */
  useEffect(() => {
    if (!isHydrated || !originCity || !destinationCity || originCity.code === destinationCity.code) {
      setDistanceKm(null);
      setDistanceError(
        originCity && destinationCity
          ? "مبدأ و مقصد یکی است؛ برای محاسبهٔ جاده دو شهر متفاوت انتخاب کنید."
          : "برای اندازه‌گیری مسیر، مبدأ و مقصد را انتخاب کنید.",
      );
      return;
    }
    let cancelled = false;
    setDistanceLoading(true);
    setDistanceError("");
    fetch("/api/route/distance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin: originCity.code, destination: destinationCity.code }),
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || "مسیر دریافت نشد");
        if (!cancelled) setDistanceKm(Number(data.distanceKm));
      })
      .catch((error) => {
        if (!cancelled) {
          setDistanceKm(null);
          setDistanceError(error instanceof Error ? error.message : "مسیر دریافت نشد");
        }
      })
      .finally(() => {
        if (!cancelled) setDistanceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [destinationCity, isHydrated, originCity]);

  /**
   * A ticket (or a car) chosen for another vehicle must never be presented as
   * this trip's transport — that is how a traveller ends up reading «سفر با
   * پراید» after asking for a train. Only the open tab's own choice counts.
   */
  /**
   * What the traveller really holds for this vehicle: the outbound leg and, when
   * they picked one, the return leg — summed. A return ticket is a real cost of
   * the same journey, so leaving it out of the budget here would make every
   * later number wrong by the price of a ticket.
   */
  const outboundSelection = mode && selection.vehicleId === mode && selection.cost > 0 ? selection : null;
  const returnLeg = mode && returnSelection && returnSelection.vehicleId === mode && returnSelection.cost > 0 ? returnSelection : null;
  const transportTotal = (outboundSelection?.cost || 0) + (returnLeg?.cost || 0);
  const activeSelection = outboundSelection || returnLeg;
  const selectedName = MODE_OPTIONS.find((option) => option.id === activeSelection?.vehicleId)?.title || "";
  const budgetDifference = budget - transportTotal;
  /**
   * The very same cost table every other page prints — food, per-city
   * sightseeing and city transport included, not just the food line.
   */
  const costs = useMemo(
    () =>
      tripCostBreakdown({
        totalBudget: budget,
        travellers: passengers,
        days,
        nights: Math.max(1, days - 1),
        city: travelData.destination || "",
        tickets: transportTotal,
      }),
    [budget, days, passengers, transportTotal, travelData.destination],
  );
  const dailyCosts = costs.food + costs.activities + costs.localTransport;
  const forStay = budget - transportTotal - dailyCosts;

  /**
   * The dial at the top of the choice: the same arithmetic as the lines around
   * it, plus — when the page really knows one — the cheapest alternative that
   * already came back from the ticket sources.
   */
  const gaugeAlternative = useMemo(() => {
    if (!activeSelection) return null;
    const others = (Object.entries(cheapest) as [TicketMode, number | null | undefined][])
      .filter(([ticketMode, price]) => ticketMode !== activeSelection.vehicleId && typeof price === "number" && price > 0 && price < activeSelection.cost)
      .map(([ticketMode, price]) => ({ mode: ticketMode as string, priceToman: price as number }))
      .sort((a, b) => a.priceToman - b.priceToman);
    return others[0] || null;
  }, [activeSelection, cheapest]);

  const gauge = useMemo(
    () =>
      budgetGauge({
        totalMillions: travelData.budget,
        transportToman: transportTotal,
        travellers: passengers,
        days,
        city: travelData.destination || "",
        cheaperAlternative: gaugeAlternative,
      }),
    [activeSelection, days, gaugeAlternative, passengers, transportTotal, travelData.budget, travelData.destination],
  );

  // When the chosen ticket does not fit the total budget, the bar above speaks
  // — with the exact shortfall and a one-tap fix. The orb stays quiet so the
  // traveller is not told the same thing twice.

  /**
   * «بلیتی که قبلاً انتخاب کرده بودم از دست نرود» — one-time migration.
   *
   * Before this round the trip's ticket lived in the shared context as a single
   * object. It is the outbound of a one-way trip as far as anyone can honestly
   * tell, so it is moved into the book instead of being treated as «no choice»
   * (which is exactly how a deploy would have eaten a traveller's ticket).
   */
  const migrated = useRef(false);
  useEffect(() => {
    if (!isReady || !isHydrated) return;
    /**
     * Order matters: the flag may only be raised once the book really knows
     * something. Raising it before the migrated book lands let the very next
     * effect read «an empty book» as «the traveller chose nothing» and clear the
     * trip's ticket — a one-character mistake with a whole ticket as the cost.
     */
    if (book.outbound || book.return) {
      migrated.current = true;
      return;
    }
    if (migrated.current) return;
    const fromTrip = reconcileLegBook(readLegBook(travelData.transport), {
      departureDate: travelData.departureDate || "",
      returnDate: travelData.returnDate || "",
    }).book;
    if (fromTrip.outbound || fromTrip.return) {
      hydrateBook(fromTrip);
      return;
    }
    migrated.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, isHydrated, book, travelData.departureDate, travelData.returnDate, travelData.transport]);

  /* ------------------------------------------- keep the choice in the context */
  useEffect(() => {
    /**
     * The trip's transport is the *book*: an outbound leg and, independently, a
     * return leg. What is written here is exactly what this page holds — never
     * more (no invented leg) and never less (choosing the return must not erase
     * the outbound).
     *
     * One compatibility guard survives from earlier rounds: a ticket whose mode
     * belongs to a vehicle the traveller is not looking at is not this trip's
     * transport. It is left out so no later page can print «سفر با پراید» for
     * somebody looking at train tickets.
     */
    if (!isReady || !isHydrated || !migrated.current) return;
    const sameVehicle = (leg: LegSelection | null) => !mode || !leg || leg.vehicleId === mode;
    const next: LegBook = {
      outbound: sameVehicle(book.outbound) ? book.outbound : null,
      return: sameVehicle(book.return) ? book.return : null,
    };
    setTravelData((current) => {
      if (!next.outbound && !next.return) {
        return current.transport ? { ...current, transport: null } : current;
      }
      const stored = readLegBook(current.transport);
      const same =
        JSON.stringify(stored.outbound) === JSON.stringify(next.outbound) &&
        JSON.stringify(stored.return) === JSON.stringify(next.return);
      if (same && current.transport) return current;
      return {
        ...current,
        transport: {
          ...(next.outbound || next.return || {}),
          outbound: next.outbound,
          return: next.return,
          origin: current.origin,
          destination: current.destination,
          departureDate: current.departureDate,
          returnDate: current.returnDate,
          travelers: current.travelers,
          days: current.days,
        },
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, isHydrated, isReady, mode, setTravelData]);

  /**
   * When the trip's own dates move (here, in the calendar, or by an earlier
   * phase), a ticket leg read for another day is no longer this trip's ticket.
   * The reconciliation is the same function the page uses for its own calendar,
   * so a change coming from anywhere lands the same way.
   */
  useEffect(() => {
    if (!isReady || !isHydrated || !migrated.current) return;
    const reconciled = reconcileLegBook(book, {
      departureDate: travelData.departureDate || "",
      returnDate: travelData.returnDate || "",
    });
    /**
     * The book is the single source of truth for the legs: a stale leg is
     * dropped *here*, and the effect below carries the result into the trip.
     * (Writing the trip first and then re-writing the book from its old value is
     * exactly how the return ticket kept coming back to life.)
     */
    if (reconciled.dropped.length) replaceBook(reconciled.book);
    if (reconciled.days !== null && reconciled.days !== travelData.days) {
      setTravelData((current) =>
        current.days === reconciled.days ? current : { ...current, days: reconciled.days as number },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, isReady, isHydrated, travelData.departureDate, travelData.returnDate, travelData.days]);

  /**
   * Changing a date is one decision that reaches every later phase.
   *
   * The traveller's example: «۱۷ تا ۲۴ می‌خواستم؛ ۲۲ را گرفتم رفت و ۲۴ را
   * برگشت». From that moment the trip is two days, not seven — so the length
   * (`days`), the room's check-in/check-out, every ticket leg and every derived
   * price (food, sightseeing, city transport, the room total) have to follow in
   * the same breath. Anything left frozen on the old dates would quietly price a
   * journey nobody is taking.
   *
   * The two dates also have to stay a real journey, so moving one past the other
   * pulls the other along (keeping the same number of nights, never fewer than
   * one) instead of leaving a trip that ends before it begins.
   */
  const changeJourney = useCallback(
    (field: "origin" | "destination" | "departureDate" | "returnDate", value: string) => {
      setTravelData((current) => {
        const next = { ...current, [field]: value };
        if (field === "departureDate" && value) {
          const nights = current.returnDate && current.returnDate > current.departureDate
            ? Math.round((Date.parse(`${current.returnDate}T00:00:00Z`) - Date.parse(`${current.departureDate}T00:00:00Z`)) / 86_400_000)
            : Math.max(1, Number(current.days) || 1);
          if (!current.returnDate || current.returnDate <= value) next.returnDate = addDaysToIso(value, Math.max(1, nights));
        }
        if (field === "returnDate" && value && current.departureDate && value <= current.departureDate) {
          next.departureDate = addDaysToIso(value, -1) >= todayIso() ? addDaysToIso(value, -1) : current.departureDate;
        }
        return applyDates(next);
      });
    },
    [setTravelData],
  );

  /**
   * Writes the consequences of a date change into the trip, in one place, so a
   * date can never move in one field and stay frozen in another.
   *
   *  - `days` = the real length of the journey (nights + 1), which is what every
   *    cost line and every day of the plan is built from;
   *  - a chosen room keeps its own dates in step (check-in = departure,
   *    check-out = return) and its total is re-priced for the new number of
   *    nights, using the room's own nightly rate — never a made-up number;
   *  - a ticket leg whose date no longer matches the trip is dropped **for that
   *    leg only** (a train for the 17th is not a train for the 22nd), and the
   *    other leg is untouched.
   */
  const applyDates = useCallback(
    (data: TravelData): TravelData => {
      const departureDate = data.departureDate || "";
      const returnDate = data.returnDate || "";
      const nights = nightsBetween(departureDate, returnDate);
      const daysFromDates = nights === null ? null : nights;

      let accommodation = data.accommodation;
      if (accommodation && accommodation.status === "selected") {
        const perNight = Number(accommodation.pricePerNightToman);
        const nextNights = nights && nights > 0 ? nights : Number(accommodation.nights);
        const repriced = Number.isFinite(perNight) && perNight > 0 && Number.isFinite(nextNights) && nextNights > 0
          ? Math.round(perNight * nextNights)
          : Number(accommodation.cost);
        accommodation = {
          ...accommodation,
          checkIn: departureDate || accommodation.checkIn,
          checkOut: returnDate || accommodation.checkOut,
          nights: Number.isFinite(nextNights) ? nextNights : accommodation.nights,
          cost: Number.isFinite(repriced) ? repriced : accommodation.cost,
        };
      }

      return {
        ...data,
        ...(daysFromDates !== null ? { days: daysFromDates } : {}),
        accommodation,
      };
    },
    [],
  );

  const chooseMode = (next: TravelMode) => {
    // A real decision, remembered in this browser only — the taste profile's food.
    recordTaste("mode", next);
    setMode(next);
    /**
     * The vehicle chosen here is the trip's vehicle from now on: the stay step,
     * the plan and the shared link all read `preferredMode`, and it is what the
     * header prints. Only the four real modes are ever stored.
     */
    if (next !== (travelData.preferredMode as TravelMode)) {
      setTravelData((current) => ({ ...current, preferredMode: next }));
    }
    if (next === "car" && selection.vehicleId !== "car") return;
    if (next !== "car" && selection.vehicleId === "car") return;
  };

  const onCarSelect = ({ total, details }: { total: number; perPassenger: number; details: Record<string, unknown> }) => {
    const carName = typeof details.carName === "string" ? details.carName : undefined;
    selectVehicle("car", total, {
      carName,
      details,
      provider: "safarino",
      // Later steps (budget, itinerary, PDF) show this as the chosen transport.
      providerLabel: "ماشین شخصی",
      offerTitle: carName ? `${carName} · محاسبهٔ کامل` : "محاسبهٔ کامل خودرو",
    });
  };

  const hints: Partial<Record<TravelMode, string>> = {
    plane: cheapest.plane ? `از ${money(cheapest.plane)} هر نفر` : undefined,
    train: cheapest.train ? `از ${money(cheapest.train)} هر نفر` : undefined,
    bus: cheapest.bus ? `از ${money(cheapest.bus)} هر نفر` : undefined,
    car: distanceKm ? "محاسبهٔ کامل با مسافت واقعی" : undefined,
  };

  const modeLabel = MODE_OPTIONS.find((option) => option.id === mode)?.title;

  return (
    <MotionConfig reducedMotion="user">
      <main id="main" dir="rtl" className="relative min-h-screen overflow-hidden px-4 pb-32 pt-6 sm:px-6 lg:px-8">
        <SnapshotKeeper />
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute inset-0 page-sky" />
          <div className="absolute inset-0 grid-lines opacity-60" />
          <div className="aurora">
            <span className="-top-24 right-[5%] h-96 w-96 animate-float bg-teal-500/25" />
            <span className="left-[2%] top-[32rem] h-80 w-80 animate-float bg-sky-500/20 [animation-delay:1.5s]" />
          </div>
        </div>

        <SiteHeader />

        <TravelSteps current={2} done={[1]} />

        <NextStepBar
          summary={
            activeSelection
              ? `${selectedName} · ${money(transportTotal)}${returnLeg ? " · رفت و برگشت" : ""}${activeSelection.offerTitle ? ` · ${activeSelection.offerTitle}` : ""}`
              : selection.cost > 0
                ? "این انتخاب مربوط به وسیلهٔ دیگری است — بلیت همین وسیله را انتخاب کن"
                : "هنوز وسیلهٔ سفر انتخاب نشده"
          }
          hint={
            activeSelection
              ? `از بودجهٔ ${money(budget)}، ${money(Math.max(0, budget - transportTotal))} باقی می‌ماند؛ از آن، ${money(costs.food)} پول غذا و ${money(costs.activities + costs.localTransport)} گشت‌وگذار و رفت‌وآمد شهری کنار گذاشته می‌شود.`
              : "یک بلیت یا ماشین را انتخاب کن؛ بعد اقامتگاه."
          }
          ready={Boolean(activeSelection)}
          blockedNote="برای ادامه، یکی از بلیت‌ها (رفت یا برگشت) را انتخاب کن، ماشین شخصی را حساب کن، یا اگر بلیت نمی‌خواهی این مرحله را رد کن."
          href="/accommodation"
          ctaLabel="ادامه به اقامتگاه"
          /**
           * الگوى «رد کردن»: یک بلیت انتخاب‌نکردن هم یک تصمیم واقعی است، نه
           * بن‌بست. تا پیش از این، دکمهٔ ادامه با انتخاب‌نکردن قفل می‌شد و
           * مسافری که نمی‌خواست بلیت بگیرد در همین صفحه گیر می‌افتاد.
           */
          secondary={
            activeSelection
              ? undefined
              : { label: "رد کردن بلیت و رفتن به اقامتگاه", onClick: () => window.location.assign("/accommodation") }
          }
        />

        <div className="mx-auto max-w-6xl pb-16 pt-8">
          {/* ------------------------------------------------ the journey's own picture */}
          <div className="mb-4" data-reveal="">
            <SceneBanner
              scene="hero"
              eyebrow={<><Sparkles className="h-3.5 w-3.5" /> مرحلهٔ دوم: حمل‌ونقل</>}
              title={
                travelData.origin && travelData.destination
                  ? `${travelData.origin} به ${travelData.destination}`
                  : travelData.destination
                    ? `سفر به ${travelData.destination}`
                    : "راهِ رسیدن، انتخاب توست"
              }
              subtitle="قطار، اتوبوس، هواپیما یا ماشین خودت — بلیت واقعی با قیمت و ساعت، و رفت و برگشت کاملاً جدا از هم."
            />
          </div>
          {/* ------------------------------------------------ trip summary */}
          <section className="glass panel-edge overflow-hidden p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="flex w-full flex-wrap items-center gap-2 text-lg font-black text-white sm:w-auto sm:text-xl">
                  <span className="chip border-cyan-500/30 bg-cyan-50 !text-cyan-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    مرحلهٔ دوم: حمل‌ونقل
                  </span>
                  <span>
                    {/* Only a route that is real gets named: «بلیت رشت به مقصد» was
                        a sentence with a hole in it. */}
                    {travelData.origin && travelData.destination
                      ? `بلیت ${travelData.origin} به ${travelData.destination}`
                      : travelData.destination
                        ? `بلیت تا ${travelData.destination}`
                        : travelData.origin
                          ? `بلیت از ${travelData.origin}`
                          : "بلیت سفر"}
                  </span>
                </h1>
                <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px]">
                  <MapPin className="h-3.5 w-3.5 text-cyan-700" />
                  <b className="text-white">{travelData.origin || "مبدأ؟"}</b>
                  <ArrowLeft className="h-3 w-3 text-slate-500" />
                  <b className="text-white">{travelData.destination || "مقصد؟"}</b>
                </span>
                <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10.5px] text-slate-300">
                  <CalendarDays className="h-3.5 w-3.5 text-cyan-700" />
                  {travelData.departureDate ? formatJalaliDate(travelData.departureDate) : "تاریخ؟"}
                  {travelData.returnDate ? ` تا ${formatJalaliDate(travelData.returnDate)}` : ""}
                </span>
                <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10.5px] text-slate-300">
                  <Users className="h-3.5 w-3.5 text-cyan-700" />
                  {fa.format(passengers)} مسافر · {fa.format(days)} روز
                </span>
                <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10.5px] text-slate-300">
                  <Route className="h-3.5 w-3.5 text-cyan-700" />
                  {distanceLoading ? "…" : distanceKm ? `${fa.format(distanceKm)} کیلومتر` : "مسیر نامشخص"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingTrip((value) => !value)}
                aria-expanded={editingTrip}
                className="btn-ghost !px-3 !py-2 text-[10.5px]"
              >
                <Pencil className="h-3 w-3" />
                ویرایش سفر
                <ChevronDown className={`h-3 w-3 transition ${editingTrip ? "rotate-180" : ""}`} />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {editingTrip ? (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 lg:grid-cols-[1.2fr_1fr]">
                    <div className="relative z-30 grid gap-3 sm:grid-cols-2">
                      <CityCombobox
                        label="مبدأ"
                        value={travelData.origin}
                        cities={citiesForTransport(mode === "bus" ? "bus" : mode === "train" ? "train" : "plane")}
                        placeholder="مثلاً تهران"
                        onChange={(city) => changeJourney("origin", city.name)}
                      />
                      <CityCombobox
                        label="مقصد"
                        value={travelData.destination}
                        cities={citiesForTransport(mode === "bus" ? "bus" : mode === "train" ? "train" : "plane")}
                        placeholder="مثلاً مشهد"
                        onChange={(city) => changeJourney("destination", city.name)}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <JalaliRangeCalendar
                        departureDate={travelData.departureDate}
                        returnDate={travelData.returnDate}
                        roundTrip={roundTrip}
                        onRoundTripChange={(value) => {
                          setRoundTrip(value);
                          if (!value) changeJourney("returnDate", "");
                        }}
                        onChange={(field, value) => changeJourney(field, value)}
                        availability={mode !== "car" ? ticketAvailability : undefined}
                      />
                      <PassengerSelector
                        adults={travelData.travelers}
                        children={travelData.children}
                        infants={travelData.infants}
                        onChange={(field, value) => {
                          setTravelData((current) => ({
                            ...current,
                            [field]: value,
                            infants:
                              field === "travelers"
                                ? Math.min(current.infants, value)
                                : field === "infants"
                                  ? Math.min(value, current.travelers)
                                  : current.infants,
                          }));
                        }}
                      />
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </section>

          {/* ------------------------------------------------ mode + budget */}
          <div className="mt-5">
            {/* The same reminders as the trip page, thinned to what is urgent now. */}
            <TripReminders compact className="mb-3" />
            <BudgetBar
              className="mb-4"
              itemToman={transportTotal}
              itemLabel={activeSelection ? `بلیت ${selectedName}${returnLeg ? " (رفت و برگشت)" : ""}` : "بلیت این سفر"}
              ticketToman={transportTotal}
              stayToman={Number(travelData.accommodation?.cost) || 0}
              /* A real cheaper ticket, but only one this page actually read. */
              cheaperTicketToman={gaugeAlternative ? gaugeAlternative.priceToman * passengers : null}
              cheaperTicketLabel={
                gaugeAlternative
                  ? `${gaugeAlternative.mode === "plane" ? "هواپیما" : gaugeAlternative.mode === "train" ? "قطار" : "اتوبوس"} · ${money(gaugeAlternative.priceToman)} هر نفر`
                  : null
              }
            />
            <ModeChooser
              mode={mode}
              onChoose={chooseMode}
              budgetMillions={travelData.budget}
              hints={hints}
              counts={modeCounts}
              countsLoading={modeCountsLoading}
            />

            {/**
             * «پول غذا را کنار گذاشتیم» — the same five-row table the stay, the
             * plan and the dashboard read, shown here so the traveller sees this
             * phase's own arithmetic before choosing: ticket, room, food,
             * sightseeing, city transport, and what is left.
             */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
              <span className="text-[10.5px] font-black text-white">از بودجهٔ {money(budget)}:</span>
              {[
                { label: returnLeg ? "بلیت رفت و برگشت" : "بلیت", value: transportTotal, tone: "text-cyan-700" },
                { label: "پول غذا", value: costs.food, tone: "text-slate-300" },
                { label: "گشت‌وگذار", value: costs.activities + costs.localTransport, tone: "text-slate-300" },
              ].map((row) => (
                <span key={row.label} className={`text-[10.5px] ${row.tone}`}>
                  {row.label} <b className="text-white">{money(row.value)}</b>
                </span>
              ))}
              <span className={`text-[10.5px] ${activeSelection ? "text-emerald-600" : "text-slate-400"}`}>
                {activeSelection ? "باقی‌مانده برای اقامت" : "باقی‌مانده"} <b>{money(Math.max(0, budget - transportTotal - costs.food - costs.activities - costs.localTransport))}</b>
              </span>
              <span className="text-[10px] text-slate-500">پول غذا و گشت‌وگذار تخمین با نرخ هر نفر هر روز است؛ بلیت واقعی است.</span>
            </div>
          </div>

          {/* ------------------------------------ the package's own ticket */}
          {packageTicket ? (
            <div className="glass mt-5 flex flex-col gap-3 border border-emerald-400/25 bg-emerald-400/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-600">
                  <Ticket className="h-5 w-5" />
                </span>
                <div>
                  <b className="block text-[12.5px] font-black text-white">بلیت همین پیشنهاد ویژه انتخاب شده است</b>
                  <p className="mt-1 text-[10.5px] leading-6 text-slate-300">
                    {packageTicket.operator}
                    {packageTicket.service ? ` · ${packageTicket.service}` : ""} · {money(packageTicket.priceToman)} هر نفر · منبع {packageTicket.providerLabel}
                    {packageTicket.departure ? ` · حرکت ${formatJalaliDate(packageTicket.departure.slice(0, 10))} ${packageTicket.departure.slice(11, 16)}` : ""}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-5 text-emerald-700/80">
                    اقامتگاه این بسته هم ثبت شد؛ در مرحلهٔ اقامتگاه همان انتخاب می‌ماند مگر خودت عوضش کنی.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <a href={packageTicket.bookingUrl} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[10px] font-bold text-slate-200 hover:bg-white/10">
                  دیدن در {packageTicket.providerLabel}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPackageTicket(null);
                    selectVehicle(mode || packageTicket.mode, 0);
                    try { window.sessionStorage.removeItem(LINK_APPLIED_KEY); } catch { /* ignore */ }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-turquoise-400/30 bg-turquoise-400/10 px-3 py-2 text-[10px] font-bold text-turquoise-800 hover:bg-turquoise-400/20"
                >
                  <X className="h-3 w-3" />
                  تغییر این بلیت
                </button>
              </div>
            </div>
          ) : null}

          {/* ------------------------------------------------------- panels */}
          <div className="mt-5">
            {!mode ? (
              <div className="glass p-6 text-center">
                <b className="text-sm font-black text-white">اول وسیله را انتخاب کن</b>
                <p className="mx-auto mt-2 max-w-md text-[11px] leading-6 text-slate-400">
                  وقتی یکی از چهار کارت بالا را بزنی، دقیقاً همان بخش باز می‌شود: بلیت‌های واقعی همان وسیله، یا محاسبهٔ کامل هزینهٔ ماشین شخصی. هیچ‌چیز با هم قاطی نمی‌شود.
                </p>
              </div>
            ) : mode === "car" ? (
              <CarPlanner
                roadDistanceKm={distanceKm}
                distanceLoading={distanceLoading}
                distanceError={distanceError}
                origin={travelData.origin}
                destination={travelData.destination}
                passengers={passengers}
                days={days}
                roundTrip={roundTrip}
                initialCarId={typeof selection.details?.carId === "string" ? selection.details.carId : undefined}
                selected={selection.vehicleId === "car"}
                onSelect={onCarSelect}
              />
            ) : (
              <TicketSearch
                key={mode}
                onFixDate={() => setEditingTrip(true)}
                onAvailability={setTicketAvailability}
                mode={mode}
                roundTrip={roundTrip}
                active
                selectedIds={{
                  outbound: selection.vehicleId === mode ? selection.offerId : undefined,
                  return: returnLeg?.offerId,
                }}
                returnMissing={Boolean(roundTrip && outboundSelection && !returnLeg)}
                onLegDateMoved={clearLeg}
                onSelect={(payload) =>
                  selectVehicle(payload.mode, payload.total, {
                    leg: payload.leg,
                    unitPrice: payload.unitPrice,
                    offerId: payload.offerId,
                    offerTitle: payload.offerTitle,
                    provider: payload.provider,
                    providerLabel: payload.providerLabel,
                    bookingUrl: payload.bookingUrl,
                    fetchedAt: payload.fetchedAt,
                    // The date this leg was read for, so a later date change can
                    // tell «this ticket is for the 22nd» from a stale one.
                    date: payload.leg === "return" ? travelData.returnDate : travelData.departureDate,
                  })
                }
                onCheapestChange={(ticketMode, unitPrice) => setCheapest((current) => ({ ...current, [ticketMode]: unitPrice }))}
              />
            )}
          </div>

          {/* -------------------------------------------------- comparison */}
          {activeSelection ? (
            <motion.section
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass mt-5 flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-400/10 text-emerald-600">
                  <Check className="h-5 w-5" />
                </span>
                <div>
                  <span className="text-[10px] text-slate-500">وسیلهٔ انتخابی شما</span>
                  <b className="mt-0.5 block text-[12.5px] text-white">
                    {selectedName} · {money(transportTotal)}
                    {returnLeg ? <span className="font-normal text-slate-300"> — جمع رفت و برگشت</span> : null}
                  </b>
                  {/**
                   * Each leg on its own line: what was picked, and a way to drop
                   * that one leg only. Dropping the return must never touch the
                   * outbound, and the page has to make that obvious.
                   */}
                  <div className="mt-1.5 flex flex-col gap-1">
                    {([
                      ["outbound", outboundSelection],
                      ["return", returnLeg],
                    ] as const).map(([leg, selectionForLeg]) =>
                      selectionForLeg ? (
                        <span key={leg} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-slate-300">
                          <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold text-cyan-700">
                            {LEG_LABELS[leg]}
                          </span>
                          <span className="text-white">{selectionForLeg.offerTitle || selectionForLeg.carName || "بلیت"}</span>
                          <span className="text-slate-400">{money(selectionForLeg.cost)}</span>
                          <button
                            type="button"
                            onClick={() => clearLeg(leg)}
                            className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-white/10"
                          >
                            حذف {LEG_LABELS[leg]}
                          </button>
                        </span>
                      ) : (
                        <span key={leg} className="flex items-center gap-2 text-[10px] text-slate-500">
                          <span className="rounded-md border border-dashed border-white/15 px-1.5 py-0.5 text-[10px] font-bold">
                            {LEG_LABELS[leg]}
                          </span>
                          {leg === "return" ? "انتخاب نشده — رفت دست‌نخورده است" : "انتخاب نشده"}
                        </span>
                      ),
                    )}
                  </div>
                  <span className={`mt-0.5 flex items-center gap-1 text-[10px] ${budgetDifference >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    <Wallet className="h-3 w-3" />
                    {budgetDifference >= 0
                      ? `از بودجهٔ ${millions(budget)}، ${millions(budgetDifference)} باقی می‌ماند`
                      : `${millions(Math.abs(budgetDifference))} بیشتر از بودجهٔ ${millions(budget)}`}
                  </span>
                  {budgetDifference >= 0 ? (
                    <span className="mt-1 block text-[10.5px] leading-5 text-slate-400">
                      از این {millions(budgetDifference)}، پول غذا {millions(costs.food)}، گشت‌وگذار {millions(costs.activities)} و رفت‌وآمد شهری {millions(costs.localTransport)} کنار گذاشته می‌شود (هر نفر هر روز ۱٬۰۰۰٬۰۰۰ غذا و گشت‌وگذار و رفت‌وآمد، برای {fa.format(passengers)} نفر و {fa.format(days)} روز)؛
                      یعنی برای اقامت حدود <b className={forStay >= 0 ? "text-cyan-700" : "text-rose-600"}>{millions(Math.max(0, forStay))}</b> می‌مانَد.
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="w-full lg:max-w-[420px]">
                <BudgetGauge gauge={gauge} compact />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <a href="/accommodation" className="btn-primary !px-4 !py-2.5 text-[11px]">
                  گام بعدی: انتخاب اقامتگاه
                  <ArrowLeft className="h-3.5 w-3.5" />
                </a>
                <a href="/itinerary" className="btn-ghost !px-4 !py-2.5 text-[11px]">
                  دیدن برنامهٔ روزبه‌روز
                </a>
              </div>
            </motion.section>
          ) : null}

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[10.5px] text-slate-500">
            {modeLabel ? `${modeLabel} انتخاب شده — ` : ""}انتخاب‌ها خودکار در همین مرورگر ذخیره می‌شوند و به سرور فرستاده نمی‌شوند.
          </p>
        </div>
      </main>
    </MotionConfig>
  );
}

export default function TransportPage() {
  return (
    <TransportProvider>
      <TransportPageContent />
    </TransportProvider>
  );
}
