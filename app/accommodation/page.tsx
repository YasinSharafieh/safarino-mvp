"use client";

import { useAutoRefreshOnReturn } from "@/lib/use-auto-refresh";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, BedDouble, Building2, Check, CircleAlert, ExternalLink, Hotel as HotelIcon, House, LoaderCircle, MapPin, RotateCcw, Search, SlidersHorizontal, Sparkles, Users, WalletCards } from "lucide-react";
import TravelSteps from "@/components/TravelSteps";
import AccommodationCard from "@/components/AccommodationCard";
import ProviderBadge from "@/components/ProviderBadge";
import JalaliRangeCalendar from "@/components/JalaliRangeCalendar";
import PassengerSelector from "@/components/PassengerSelector";
import FilterSelect from "@/components/FilterSelect";
import { useTravel } from "../context/TravelContext";
import { categorizeStay, STAY_TYPE_FILTERS } from "@/lib/accommodation-types";
import type { AccommodationGroup, AccommodationKind, AccommodationOffer, ProviderSearchStatus } from "@/lib/accommodation-types";
import CityCombobox from "@/components/CityCombobox";
import { orderedTravelCities } from "@/lib/start-flow";
import { addDaysToIso, formatJalaliDate, todayIso } from "@/lib/jalali";
import { sameCityName } from "@/lib/city-match";
import { ACCOMMODATION_RESULTS_KEY, ACCOMMODATION_SELECTION_KEY, buildAccommodationSelection } from "@/lib/accommodation-selection";

const STORAGE_KEY = ACCOMMODATION_SELECTION_KEY;
const numberFormatter = new Intl.NumberFormat("fa-IR");
const compactFormatter = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const formatNumber = (value: number) => numberFormatter.format(Math.round(value));
const formatToman = (value: number) => `${formatNumber(value)} تومان`;
const formatCompact = (value: number) => `${compactFormatter.format(value / 1_000_000)} میلیون تومان`;

/** Folds Persian/Arabic letter variants and zero-width joiners so a typed name still matches. */
function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[۰-۹٠-٩]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(digit) % 10))
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .replace(/\s+/g, " ");
}

type SearchResponse = {
  priceTrend?: {
    latest: { at: string; priceToman: number; offers: number };
    baseline: { at: string; priceToman: number; offers: number };
    deltaToman: number;
    deltaPct: number;
    direction: "down" | "up" | "flat";
    message: string;
    readings: number;
  } | null;
  cached?: boolean;
  savedAt?: string;
  fromStore?: string;
  success: boolean;
  error?: string;
  offers?: AccommodationOffer[];
  groups?: AccommodationGroup[];
  providerStatuses?: ProviderSearchStatus[];
  found?: number;
  offerCount?: number;
  propertyCount?: number;
  deduplicatedCount?: number;
  partial?: boolean;
  city?: string;
  fetchedAt?: string;
};

type Choice = "search" | "reserved" | "skipped";

function savedStatus(value: Record<string, unknown> | null): Choice | null {
  const status = value?.status;
  if (status === "selected") return "search";
  if (status === "reserved") return "reserved";
  if (status === "skipped") return "skipped";
  return null;
}

import SnapshotKeeper from "@/components/SnapshotKeeper";
import SceneBanner from "@/components/visual/SceneBanner";
import SiteHeader from "@/components/SiteHeader";
import NextStepBar from "@/components/NextStepBar";
import { bestStay } from "@/lib/budget-fit";
import TripCostTable from "@/components/TripCostTable";
import BudgetBar from "@/components/BudgetBar";
import TripReminders from "@/components/TripReminders";
import { recordTaste } from "@/lib/taste-profile";
import CompanionAdvice from "@/components/CompanionAdvice";
import PriceWatch, { type PriceTrendView } from "@/components/PriceWatch";
import { ticketStayCheck } from "@/lib/ticket-timing";
import { costTableFootnote, tripCostBreakdown } from "@/lib/trip-costs";
import { chosenTransport } from "@/lib/transport-selection";
import BudgetGauge from "@/components/BudgetGauge";
import { robinPlan, type RobinOffer } from "@/lib/budget-robin";
import { budgetGauge } from "@/lib/budget-gauge";

/** Every ordering a traveller reasonably asks for, in one place. */
export type StaySort = "cheapest" | "priciest" | "rating" | "luxury" | "reviews";

function compareOffers(sort: StaySort) {
  return (a: AccommodationOffer, b: AccommodationOffer): number => {
    switch (sort) {
      case "priciest":
        return b.priceTotalToman - a.priceTotalToman;
      case "rating":
        return (b.rating || 0) - (a.rating || 0) || b.reviewCount - a.reviewCount;
      case "luxury":
        // Stars first, then the guest score, then the price (the richer room wins a tie).
        return (b.stars || 0) - (a.stars || 0) || (b.rating || 0) - (a.rating || 0) || b.priceTotalToman - a.priceTotalToman;
      case "reviews":
        return b.reviewCount - a.reviewCount || (b.rating || 0) - (a.rating || 0);
      case "cheapest":
      default:
        return a.priceTotalToman - b.priceTotalToman;
    }
  };
}

export default function AccommodationPage() {
  const { travelData, setTravelData, isHydrated } = useTravel();
  const initialized = useRef(false);
  const restoredChildAges = useRef<number[] | null>(null);
  const restoredInfantAges = useRef<number[] | null>(null);
  /**
   * The phase opens with prices on screen, not with an empty box.
   *
   * The traveller already gave the city, the dates and the party in the steps
   * before this one, so asking them to press «جستجو» again was a click too
   * many — and a traveller who never pressed it saw «جستجو را اجرا کن» and
   * concluded the site found nothing. Once per arriving trip the real search
   * runs by itself; a later date or city change still needs its own press,
   * because those are the traveller's own decisions.
   */
  const autoSearched = useRef("");
  const [kind, setKind] = useState<AccommodationKind>("hotel");
  /**
   * One search can return 260 places, and before this every one of them was
   * mounted at once: 1.8 MB of HTML and a scroll nobody finishes. Twelve cards
   * are drawn first and the traveller asks for more — the rest of the list stays
   * in memory, so nothing is lost, only not painted.
   */
  const [visibleCount, setVisibleCount] = useState(12);
  /* One silent retry per search — absorbs a hiccup, never loops. */
  const stayRetried = useRef(false);
  const [city, setCity] = useState("");
  /** The same ordered city list the origin/destination step offers. */
  const accommodationCities = useMemo(() => orderedTravelCities(), []);
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [childAges, setChildAges] = useState<number[]>([]);
  const [infantAges, setInfantAges] = useState<number[]>([]);
  const [offers, setOffers] = useState<AccommodationOffer[]>([]);
  const [groups, setGroups] = useState<AccommodationGroup[]>([]);
  const [priceTrend, setPriceTrend] = useState<PriceTrendView | null>(null);

  /**
   * The cheapest room the traveller can actually book on this page — used by the
   * budget rescue only when it really exists, so a cheaper alternative is never
   * an invented one.
   */
  const cheapestRoom = useMemo(() => {
    const all = groups.flatMap((group) => group.offers).filter((offer) => Number(offer.priceTotalToman) > 0);
    if (!all.length) return null;
    return all.reduce((best, offer) => (offer.priceTotalToman < best.priceTotalToman ? offer : best), all[0]);
  }, [groups]);
  const [providerStatuses, setProviderStatuses] = useState<ProviderSearchStatus[]>([]);
  const [found, setFound] = useState(0);
  const [offerCount, setOfferCount] = useState(0);
  const [deduplicatedCount, setDeduplicatedCount] = useState(0);
  const [resolvedCity, setResolvedCity] = useState("");
  const [fetchedAt, setFetchedAt] = useState("");
  const [fromSavedCopy, setFromSavedCopy] = useState(false);
  /** The server's own age report for this answer (`lib/freshness.ts`). */
  const [freshness, setFreshness] = useState<{ label: string; ageing: boolean; stale: boolean; comfortable: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [legacyTransportCost, setLegacyTransportCost] = useState(0);
  const [maxTotalPrice, setMaxTotalPrice] = useState(50_000_000);
  const [minRating, setMinRating] = useState(0);
  const [minStars, setMinStars] = useState(0);
  const [stayType, setStayType] = useState("all");
  const [amenity, setAmenity] = useState("all");
  const [sort, setSort] = useState<StaySort>("cheapest");
  const [nameQuery, setNameQuery] = useState("");
  const [budgetOnly, setBudgetOnly] = useState(false);
  /** What the automatic second search did, in plain words (or nothing). */
  const [fallbackNote, setFallbackNote] = useState("");
  /** The chosen room was not among the rows this particular search returned. */
  const [selectionMissing, setSelectionMissing] = useState(false);
  const fallbackTried = useRef(false);

  const accommodation = travelData.accommodation;
  const choice = savedStatus(accommodation);
  const selected = accommodation?.status === "selected" ? accommodation : null;
  const selectedId = selected ? String(selected.id || "") : "";
  const totalBudget = travelData.budget * 1_000_000;
  // Only a complete, known selection counts — never a leftover from a vehicle
  // the traveller is not using.
  const pickedTransport = chosenTransport(travelData.transport);
  const transportCost = pickedTransport ? pickedTransport.cost : legacyTransportCost;
  const accommodationCost = selected ? Math.max(0, Number(selected.cost) || 0) : 0;
  const nights = checkIn && checkOut && checkOut > checkIn
    ? Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000)
    : 0;
  const destination = city || travelData.destination || "";
  const partySize = Math.max(1, travelData.travelers + travelData.children + travelData.infants);
  const tripDays = Math.max(1, Number(travelData.days) || nights || 1);

  /**
   * One table for the whole site. Food, sightseeing (per city) and city
   * transport are all subtracted — the old version only removed the ticket and
   * the room, which made the remaining number a fantasy.
   */
  const costs = useMemo(
    () =>
      tripCostBreakdown({
        totalBudget,
        travellers: partySize,
        days: tripDays,
        nights: Math.max(1, nights || tripDays - 1 || 1),
        city: destination,
        tickets: transportCost,
        stay: accommodationCost,
      }),
    [accommodationCost, destination, nights, partySize, totalBudget, transportCost, tripDays],
  );

  /**
   * The ticket's own clock against the room's dates — the same check the plan
   * page runs, so a night nobody can use is flagged before booking.
   */
  const timing = ticketStayCheck({
    departure: pickedTransport?.departure || null,
    arrival: pickedTransport?.arrival || null,
    checkIn: checkIn || null,
    checkOut: checkOut || null,
    // With no ticket chosen yet, the page must not warn about a missing arrival
    // time it does not have.
    hasTicket: Boolean(pickedTransport),
  });

  const totalSpent = costs.totalSpent;
  const remainingBudget = costs.remaining;
  const beforeAccommodation = totalBudget - transportCost;
  const budgetPercent = Math.round((totalSpent / Math.max(totalBudget, 1)) * 100);
  // What is really left for a room: everything except the room itself.
  const stayBudget = {
    totalBudget,
    travellers: costs.travellers,
    days: costs.days,
    food: costs.food,
    activities: costs.activities,
    localTransport: costs.localTransport,
    remaining: totalBudget - costs.tickets - costs.food - costs.activities - costs.localTransport,
  };

  /**
   * The dial, using the very same numbers printed under it: the chosen ticket,
   * the chosen stay (when one is chosen) and the food money set aside for the
   * whole trip.
   */
  const gauge = useMemo(
    () =>
      budgetGauge({
        totalMillions: travelData.budget,
        transportToman: transportCost,
        accommodationToman: accommodationCost,
        travellers: Math.max(1, travelData.travelers + travelData.children + travelData.infants),
        days: Math.max(1, Number(travelData.days) || nights || 1),
        city: destination,
      }),
    [accommodationCost, destination, nights, totalBudget, transportCost, travelData.budget, travelData.children, travelData.days, travelData.infants, travelData.travelers],
  );


  /**
   * «بودجهٔ رابین‌هود»: the money the ticket did not spend is offered back on the
   * room — only among the real offers already on this page.
   */
  const robinOffers = useMemo<RobinOffer[]>(
    () =>
      groups
        .flatMap((group) => group.offers)
        .filter((offer) => Number.isFinite(offer.priceTotalToman) && offer.priceTotalToman > 0)
        .map((offer) => ({ id: offer.id, name: offer.name, typeLabel: offer.typeLabel, priceToman: offer.priceTotalToman, rating: offer.rating || null })),
    [groups],
  );

  const robin = useMemo(() => {
    if (!robinOffers.length) return null;
    return robinPlan({
      budgetToman: totalBudget,
      transportToman: transportCost,
      foodToman: stayBudget.food,
      currentStayToman: accommodationCost,
      offers: robinOffers,
    });
  }, [accommodationCost, robinOffers, stayBudget.food, totalBudget, transportCost]);

  const applyRobin = () => {
    if (!robin) return;
    const offer = groups.flatMap((group) => group.offers).find((item) => item.id === robin.offerId);
    if (offer) selectOffer(offer);
  };

  useEffect(() => {
    if (!isHydrated || initialized.current) return;
    initialized.current = true;
    const saved = travelData.accommodation;
    const arrival = travelData.departureDate || addDaysToIso(todayIso(), 7);
    const departure = travelData.returnDate > arrival ? travelData.returnDate : addDaysToIso(arrival, Math.max(1, travelData.days || 3));
    setCity(travelData.destination || "");
    setCheckIn(arrival);
    setCheckOut(departure);
    if (saved?.status === "selected") {
      if (saved.kind === "stay" || saved.kind === "hotel") setKind(saved.kind);
      /**
       * A chosen room from a *different* city is not this trip's room. It used
       * to overwrite the destination with its own city, which is how a trip to
       * رشت opened on مشهد hotels.
       */
      if (typeof saved.city === "string" && (!travelData.destination || sameCityName(saved.city, travelData.destination))) {
        setCity(saved.city);
      }
      /**
       * The chosen room's own window wins over the trip's default dates — it is
       * the date pair the traveller actually picked and priced. (Before, the
       * defaults were written first and then overwritten here, so a room that
       * was moved by a date change on the ticket step reopened on stale dates.)
       */
      if (typeof saved.checkIn === "string" && saved.checkIn) setCheckIn(saved.checkIn);
      if (typeof saved.checkOut === "string" && saved.checkOut) setCheckOut(saved.checkOut);
      if (Array.isArray(saved.childAges)) {
        restoredChildAges.current = saved.childAges.map(Number).filter(Number.isFinite);
        setChildAges(restoredChildAges.current);
      }
      if (Array.isArray(saved.infantAges)) {
        restoredInfantAges.current = saved.infantAges.map(Number).filter(Number.isFinite);
        setInfantAges(restoredInfantAges.current);
      }
    }
    try {
      const transportRaw = window.localStorage.getItem("safarino-transport-selection-v1");
      if (transportRaw) {
        const transport = JSON.parse(transportRaw) as { cost?: number };
        if (typeof transport.cost === "number" && Number.isFinite(transport.cost)) setLegacyTransportCost(Math.max(0, transport.cost));
      }
      const savedRaw = window.localStorage.getItem(STORAGE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as Record<string, unknown>;
        if (parsed.status !== "selected") window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, [isHydrated, travelData]);

  /**
   * «اقامتگاه باید همان شهر و همان تاریخ مرحلهٔ قبل را نشان بدهد.»
   *
   * The step opened on whatever was stored on this device — a previous trip's
   * city, a previous trip's nights — so a traveller planning رشت saw rooms in
   * مشهد and had to notice and correct it. The trip is now the source of truth:
   * changing the destination in an earlier step re-points the whole page at it,
   * and moving the dates moves the stay with them. Only a value that really
   * changed is touched, so a room the traveller picked for this very city and
   * these very nights keeps its own window.
   */
  const lastTripRef = useRef<{ origin: string; destination: string; departureDate: string; returnDate: string }>({
    origin: "",
    destination: "",
    departureDate: "",
    returnDate: "",
  });
  useEffect(() => {
    if (!isHydrated) return;
    const trip = {
      origin: travelData.origin || "",
      destination: travelData.destination || "",
      departureDate: travelData.departureDate || "",
      returnDate: travelData.returnDate || "",
    };
    const previous = lastTripRef.current;
    const first = !previous.destination && !previous.departureDate;
    lastTripRef.current = trip;

    // First sight of the trip is handled by the initialisation effect above.
    if (first) return;

    if (trip.destination && trip.destination !== previous.destination) {
      setCity(trip.destination);
      resetResultsForCoreChange();
    }
    if (trip.departureDate && trip.departureDate !== previous.departureDate) {
      setCheckIn(trip.departureDate);
      const out = trip.returnDate && trip.returnDate > trip.departureDate ? trip.returnDate : addDaysToIso(trip.departureDate, Math.max(1, travelData.days || 3));
      setCheckOut(out);
      resetResultsForCoreChange();
    } else if (trip.returnDate && trip.returnDate !== previous.returnDate && trip.returnDate > (trip.departureDate || "")) {
      setCheckOut(trip.returnDate);
      resetResultsForCoreChange();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, travelData.origin, travelData.destination, travelData.departureDate, travelData.returnDate, travelData.days]);

  useEffect(() => {
    setChildAges((current) => {
      const restored = restoredChildAges.current;
      restoredChildAges.current = null;
      return Array.from({ length: travelData.children }, (_, index) => restored?.[index] ?? current[index] ?? 8);
    });
  }, [travelData.children]);

  useEffect(() => {
    setInfantAges((current) => {
      const restored = restoredInfantAges.current;
      restoredInfantAges.current = null;
      return Array.from({ length: travelData.infants }, (_, index) => restored?.[index] ?? current[index] ?? 0);
    });
  }, [travelData.infants]);

  /**
   * The search runs itself once the page knows the trip, and a returning
   * traveller sees the last real answer instantly instead of an empty screen.
   */
  useEffect(() => {
    if (!isHydrated || !city || !checkIn || !checkOut || nights < 1) return;
    if (choice === "reserved" || choice === "skipped") return;
    const key = `${kind}|${city}|${checkIn}|${checkOut}|${travelData.travelers}|${travelData.children}|${travelData.infants}`;
    if (autoSearched.current === key) return;
    autoSearched.current = key;
    // A saved answer for exactly this trip: show it, then refresh in the
    // background so the numbers are today's, not yesterday's.
    if (!groups.length) {
      try {
        const raw = window.sessionStorage.getItem(ACCOMMODATION_RESULTS_KEY);
        const saved = raw ? (JSON.parse(raw) as { key?: string; groups?: AccommodationGroup[]; providerStatuses?: ProviderSearchStatus[]; fetchedAt?: string; offerCount?: number; found?: number }) : null;
        if (saved?.groups?.length) {
          const matches = !saved.key || saved.key === key;
          if (matches) {
            setGroups(saved.groups);
            setVisibleCount(12);
            setProviderStatuses(saved.providerStatuses || []);
            setFetchedAt(saved.fetchedAt || "");
            setOfferCount(Number(saved.offerCount) || saved.groups.flatMap((group) => group.offers).length);
            setFound(Number(saved.found) || saved.groups.flatMap((group) => group.offers).length);
            setFromSavedCopy(true);
          }
        }
      } catch {
        // An unreadable cache only costs one search.
      }
    }
    void searchAccommodation();
    // The trip itself is the trigger; the function is stable enough for this use.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, city, checkIn, checkOut, kind, nights, choice, travelData.travelers, travelData.children, travelData.infants]);

  function clearSelection() {
    setSelectionMissing(false);
    setTravelData((current) => ({ ...current, accommodation: null }));
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* In-memory state remains usable. */ }
  }

  /**
   * A new search invalidates the *results*, not necessarily the choice.
   *
   * Moving the trip by two days used to come through here and wipe a
   * hand-picked room, so the traveller came back to an empty step. Dates are not
   * a reason to drop a choice — the room is re-dated and re-priced instead (see
   * the effect below). A different city or a different kind of stay *is* a
   * reason: that room is not this trip's room any more.
   */
  function resetResultsForCoreChange(options: { keepSelection?: boolean } = {}) {
    fallbackTried.current = false;
    setFallbackNote("");
    setOffers([]);
    setGroups([]);
    setVisibleCount(12);
    setProviderStatuses([]);
    setFound(0);
    setOfferCount(0);
    setDeduplicatedCount(0);
    setError("");
    setFetchedAt("");
    if (selected && !options.keepSelection) clearSelection();
  }

  function changeKind(value: AccommodationKind) {
    setKind(value);
    resetResultsForCoreChange();
  }

  /**
   * «تاریخ‌ها همه‌جا اصلاح شوند» — a room chosen earlier follows the trip.
   *
   * The ticket step can move the trip by a couple of days (a real example: ۱۷–۲۴
   * became ۲۲–۲۴). A room already chosen for the old window must not sit in the
   * new one as if it still matched: its dates move with the trip and its total is
   * re-priced from the room's own nightly rate. Nothing is invented, and a room
   * whose nightly rate the source never published keeps its own total and is
   * flagged by the page instead.
   */
  useEffect(() => {
    if (!isHydrated || !travelData.departureDate || !travelData.returnDate) return;
    const inDate = travelData.departureDate;
    const outDate = travelData.returnDate > inDate ? travelData.returnDate : "";
    if (!outDate) return;
    if (checkIn === inDate && checkOut === outDate) return;
    setCheckIn(inDate);
    setCheckOut(outDate);
    const nights = Math.round((Date.parse(`${outDate}T00:00:00Z`) - Date.parse(`${inDate}T00:00:00Z`)) / 86_400_000);
    setTravelData((current) => {
      const saved = current.accommodation;
      if (!saved || saved.status !== "selected") {
        return current.days === nights ? current : { ...current, days: nights };
      }
      const nightly = Number(saved.pricePerNightToman);
      const repriced = Number.isFinite(nightly) && nightly > 0 && nights > 0 ? Math.round(nightly * nights) : Number(saved.cost);
      return {
        ...current,
        days: nights,
        accommodation: {
          ...saved,
          checkIn: inDate,
          checkOut: outDate,
          nights,
          cost: Number.isFinite(repriced) ? repriced : saved.cost,
        },
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, travelData.departureDate, travelData.returnDate]);

  function changeCity(value: string) {
    setCity(value);
    if (value !== city) resetResultsForCoreChange();
  }

  function changeDate(field: "departureDate" | "returnDate", value: string) {
    let nextIn = checkIn;
    let nextOut = checkOut;
    if (field === "departureDate") {
      nextIn = value;
      if (!nextOut || nextOut <= value) nextOut = addDaysToIso(value, Math.max(1, nights || travelData.days || 1));
      setCheckIn(value);
      setCheckOut(nextOut);
    } else {
      nextOut = value;
      setCheckOut(value);
    }
    if (nextIn && nextOut > nextIn) {
      const count = Math.round((Date.parse(`${nextOut}T00:00:00Z`) - Date.parse(`${nextIn}T00:00:00Z`)) / 86_400_000);
      setTravelData((current) => ({ ...current, days: count }));
    }
    // Changing the dates re-searches the same hotel list — it does not throw the
    // traveller's chosen room away.
    resetResultsForCoreChange({ keepSelection: true });
  }

  function changePassengers(field: "travelers" | "children" | "infants", value: number) {
    setTravelData((current) => ({ ...current, [field]: value }));
    resetResultsForCoreChange();
  }

  function chooseStatus(status: "reserved" | "skipped") {
    setTravelData((current) => ({
      ...current,
      accommodation: { status, cost: 0, checkIn, checkOut, nights, city },
    }));
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Ignore unavailable storage. */ }
  }

  function returnToSearch() {
    if (choice === "reserved" || choice === "skipped") clearSelection();
  }

  function selectOffer(offer: AccommodationOffer, selectionFetchedAt = fetchedAt) {
    recordTaste("stay", kind);
    setSelectionMissing(false);
    const selection = buildAccommodationSelection(offer, {
      city, checkIn, checkOut, nights,
      adults: travelData.travelers,
      children: travelData.children,
      infants: travelData.infants,
      childAges,
      infantAges,
      fetchedAt: selectionFetchedAt,
    });
    setTravelData((current) => ({ ...current, accommodation: selection, days: nights }));
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selection)); } catch { /* Context still preserves it. */ }
  }

  /**
   * `forceFresh` is the traveller's «read it again»; `isRetry` marks the silent
   * second attempt so a real dead end is never retried in a loop.
   */
  async function searchAccommodation(forceFresh = false, options?: { isRetry?: boolean }) {
    if (!options?.isRetry) stayRetried.current = false;
    if (!city.trim()) {
      setError("مقصد اقامت را وارد کنید.");
      return;
    }
    if (!checkIn || !checkOut || nights < 1 || nights > 30) {
      setError("تاریخ ورود و خروج معتبر با فاصلهٔ ۱ تا ۳۰ شب انتخاب کنید.");
      return;
    }
    if (kind === "hotel" && travelData.travelers > 6) {
      setError("جستجوی هتل در این نسخه برای حداکثر ۶ بزرگسال در یک اتاق است؛ برای گروه بزرگ‌تر، اقامتگاه را امتحان کنید.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/providers/accommodation/search${forceFresh ? "?refresh=1" : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, city: city.trim(), checkIn, checkOut, adults: travelData.travelers, childAges, infantAges }),
      });
      const data = await response.json() as SearchResponse;
      setProviderStatuses(data.providerStatuses || []);
      if (!response.ok || !data.success) throw new Error(data.error || "جستجو انجام نشد");
      const nextOffers = data.offers || [];
      const nextGroups = data.groups || nextOffers.map((offer) => ({ id: offer.id, matchReason: "single" as const, offers: [offer] }));
      /**
       * A guest house is a real answer when hotels are sold out.
       *
       * On the live sources some cities/dates answer with a handful of hotels
       * and hundreds of «اقامتگاه» (and the other way round). Before, that
       * looked like «پیدا نمی‌شود» and the traveller gave up. Now the other kind
       * is asked once, and the result is shown under a line that says exactly
       * what happened — never presented as if it were the first search.
       */
      if (!nextOffers.length && !fallbackTried.current) {
        fallbackTried.current = true;
        const other: AccommodationKind = kind === "hotel" ? "stay" : "hotel";
        try {
          const second = await fetch(`/api/providers/accommodation/search${forceFresh ? "?refresh=1" : ""}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: other, city: city.trim(), checkIn, checkOut, adults: travelData.travelers, childAges, infantAges }),
          });
          const alt = (await second.json()) as SearchResponse;
          const altOffers = alt.offers || [];
          if (second.ok && alt.success && altOffers.length) {
            const altGroups = alt.groups || altOffers.map((offer) => ({ id: offer.id, matchReason: "single" as const, offers: [offer] }));
            setOffers(altOffers);
            setGroups(altGroups);
            setVisibleCount(12);
            setProviderStatuses(alt.providerStatuses || []);
            setFound(Math.max(0, Number(alt.found) || 0));
            setOfferCount(Math.max(altOffers.length, Number(alt.offerCount) || 0));
            setDeduplicatedCount(Math.max(0, Number(alt.deduplicatedCount) || 0));
            setResolvedCity(alt.city || city);
            setFetchedAt(alt.fetchedAt || new Date().toISOString());
            setFromSavedCopy(Boolean(alt.cached));
            setPriceTrend(alt.priceTrend || null);
            setKind(other);
            setFallbackNote(
              `برای این تاریخ و این شهر، ${kind === "hotel" ? "هتلی با اتاق خالی" : "اقامتگاهی"} پیدا نشد؛ ${other === "hotel" ? "هتل‌های" : "اقامتگاه‌های"} واقعی همین تاریخ‌ها را آوردیم.`,
            );
            return;
          }
        } catch {
          // The empty result stands; nothing invented.
        }
      }
      setFallbackNote("");
      setOffers(nextOffers);
      setGroups(nextGroups);
      setVisibleCount(12);
      setFound(Math.max(0, Number(data.found) || 0));
      setOfferCount(Math.max(nextOffers.length, Number(data.offerCount) || 0));
      setDeduplicatedCount(Math.max(0, Number(data.deduplicatedCount) || 0));
      setResolvedCity(data.city || city);
      setFetchedAt(data.fetchedAt || new Date().toISOString());
      setFromSavedCopy(Boolean(data.cached));
      setFreshness((data as { freshness?: typeof freshness }).freshness || null);
      setPriceTrend(data.priceTrend || null);
      setTravelData((current) => ({ ...current, days: nights }));
      try {
        window.sessionStorage.setItem(ACCOMMODATION_RESULTS_KEY, JSON.stringify({
          key: `${kind}|${city}|${checkIn}|${checkOut}|${travelData.travelers}|${travelData.children}|${travelData.infants}`,
          kind,
          city: data.city || city,
          checkIn,
          checkOut,
          adults: travelData.travelers,
          children: travelData.children,
          infants: travelData.infants,
          childAges,
          infantAges,
          nights,
          fetchedAt: data.fetchedAt || new Date().toISOString(),
          providerStatuses: data.providerStatuses || [],
          groups: nextGroups,
        }));
      } catch { /* The page still works without the snapshot. */ }
      if (selectedId) {
        const flat = nextGroups.flatMap((group) => group.offers);
        const refreshed = flat.find((offer) => offer.id === selectedId);
        if (refreshed) {
          selectOffer(refreshed, data.fetchedAt || new Date().toISOString());
        } else {
          /**
           * A stay that came from a home-page package carries an id Safarino made
           * up (`pkg-…`), because the package never had the provider's own id.
           * Matching on that id could only ever fail, so the same room was shown
           * as «پیشنهاد من» while the trip believed nothing was chosen. The real
           * offer is found by what the traveller can see: the same name. When it
           * is found, the trip is pointed at the *real* id — from then on it is an
           * ordinary selection that can be changed or cancelled like any other.
           */
          const chosenName = String(accommodation?.name || "").trim();
          const sameRoom = chosenName
            ? flat.find((offer) => String(offer.name || "").trim() === chosenName)
            : undefined;
          if (sameRoom) {
            selectOffer(sameRoom, data.fetchedAt || new Date().toISOString());
          } else {
            /**
             * The chosen room is not in this answer — but that is not a reason to
             * throw it away. It used to be cleared here, and the automatic
             * recommendation then filled the gap with a completely different
             * hotel: the traveller's own room was replaced, with a green
             * «انتخاب شد» on somebody else's name. A choice is only replaced by
             * the traveller. We keep it, and the banner below says plainly that
             * this particular search did not list it.
             */
            setSelectionMissing(true);
          }
        }
      }
    } catch (caught) {
      /*
       * A dropped packet is not an answer.
       *
       * The six stay providers are reached across a path that loses connections;
       * one failure used to empty the page and print «سرور پاسخگو نبود» on a
       * city that had 200 rooms a second earlier. A transient failure now waits
       * 900ms and asks once more by itself — the traveller only ever sees the
       * *second* outcome, and only that one can be a real dead end.
       */
      const transient = caught instanceof Error && /fetch failed|NetworkError|TimeoutError|AbortError|Failed to fetch|سرور|پاسخ نداد|دیر رسید/i.test(`${caught.name} ${caught.message}`);
      if (transient && !stayRetried.current) {
        stayRetried.current = true;
        setError("شبکه لرزید؛ دارد دوباره از منابع اقامت می‌خواند…");
        setLoading(false);
        await new Promise((resolve) => setTimeout(resolve, 900));
        void searchAccommodation(false, { isRetry: true });
        return;
      }
      setOffers([]);
      setGroups([]);
      setVisibleCount(12);
      setFound(0);
      setOfferCount(0);
      setDeduplicatedCount(0);
      setError(
        transient
          ? "منابع اقامت در این لحظه کند بودند و جواب ندادند. یک بار دیگر بزن؛ تاریخ و شهر درست است."
          : caught instanceof Error
            ? caught.message
            : "جستجوی اقامت انجام نشد",
      );
    } finally {
      setLoading(false);
    }
  }

  /**
   * Returning to the tab re-reads an ageing list by itself (the rule lives in
   * `lib/use-auto-refresh.ts`). A saved copy is never auto-refreshed: that would
   * hide the fact that the traveller is looking at yesterday's prices.
   */
  useAutoRefreshOnReturn({
    shouldRefresh: Boolean(freshness?.ageing) && !fromSavedCopy,
    busy: loading,
    refresh: () => void searchAccommodation(),
  });

  const filteredGroups = useMemo(() => {
    const filtered = groups.flatMap((group) => {
      const needle = normalizeSearchText(nameQuery);
      const matching = group.offers.filter((offer) => {
        if (needle && !`${offer.name} ${offer.location} ${offer.typeLabel}`.toLowerCase().replace(/\u200c/g, " ").includes(needle)) return false;
        if (offer.priceTotalToman > maxTotalPrice) return false;
        if (budgetOnly && offer.priceTotalToman > Math.max(0, beforeAccommodation)) return false;
        if (minRating && (offer.rating || 0) < minRating) return false;
        if (kind === "hotel" && minStars && (offer.stars || 0) < minStars) return false;
        if (kind === "stay" && stayType !== "all" && categorizeStay(offer.typeLabel, offer.name).key !== stayType) return false;
        if (amenity !== "all") {
          const text = [...offer.details, ...offer.amenities].join(" ").toLowerCase();
          const terms: Record<string, RegExp> = {
            breakfast: /صبحانه/,
            wifi: /wifi|اینترنت|بي‌سیم|بی‌سیم/i,
            pool: /استخر/,
            parking: /پارکینگ/,
          };
          if (!terms[amenity]?.test(text)) return false;
        }
        return true;
      });
      if (!matching.length) return [];
      matching.sort(compareOffers(sort));
      return [{ ...group, id: matching[0].id, offers: matching }];
    });
    return filtered.sort((a, b) => compareOffers(sort)(a.offers[0], b.offers[0]));
  }, [amenity, beforeAccommodation, budgetOnly, groups, kind, maxTotalPrice, minRating, minStars, nameQuery, sort, stayType]);

  /**
   * Two providers can hand back the same place under slightly different
   * spellings (an extra «ساختمان», a stray ZWNJ). The traveller saw the same
   * guesthouse twice, so the list is folded by a normalised name *and* a
   * normalised price: identical name at a different real price is a real
   * different room, and must stay.
   */
  const uniqueGroups = useMemo(() => {
    const seen = new Set<string>();
    return filteredGroups.filter((group) => {
      const offer = group.offers[0];
      if (!offer) return true;
      const key = `${normalizeSearchText(offer.name).replace(/[\u064B-\u0652]/g, "")}|${offer.priceTotalToman}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [filteredGroups]);

  /** The slice actually painted; it grows when the traveller asks for more. */
  const shownGroups = useMemo(() => uniqueGroups.slice(0, visibleCount), [uniqueGroups, visibleCount]);

  const recommendation = useMemo(() => {
    const offers = filteredGroups.flatMap((group) =>
      group.offers.map((offer) => ({ id: offer.id, price: offer.priceTotalToman, rating: offer.rating || null })),
    );
    return bestStay(offers, { remaining: Math.max(0, stayBudget.remaining) });
  }, [filteredGroups, stayBudget.remaining]);

  /**
   * «پیشنهاد من» یک اشاره است، نه یک اقدام.
   *
   * پیش از این، صفحهٔ اقامتگاه بهترین اتاق را خودش در سفر می‌نوشت؛ مسافری که
   * هیچ کارتی را لمس نکرده بود هم اتاقی انتخاب‌شده داشت. قاعدهٔ این دور، همان
   * چیزی است که صاحب محصول خواست: سایت فقط اشاره می‌کند و در برابر بودجهٔ
   * باقی‌مانده قیمت می‌گذارد؛ انتخاب را خود مسافر با دکمهٔ همان پیشنهاد (یا
   * هر کارت دیگر) انجام می‌دهد.
   */

  function resetFilters() {
    setNameQuery("");
    setMaxTotalPrice(50_000_000);
    setMinRating(0);
    setMinStars(0);
    setStayType("all");
    setAmenity("all");
    setBudgetOnly(false);
    setSort("cheapest");
  }

  return (
    <MotionConfig reducedMotion="user">
      <main id="main" dir="rtl" className="relative min-h-screen overflow-hidden px-4 pb-32 pt-6 sm:px-6 lg:px-8">
      <SnapshotKeeper />
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute inset-0 page-sky" />
          <div className="absolute inset-0 grid-lines opacity-60" />
          <div className="aurora">
            <span className="-top-24 right-[8%] h-96 w-96 animate-float bg-teal-500/25" />
            <span className="left-[3%] top-[35rem] h-80 w-80 animate-float bg-teal-500/20 [animation-delay:1.5s]" />
            <span className="right-[35%] top-[85rem] h-72 w-72 animate-float bg-turquoise-500/15 [animation-delay:3s]" />
          </div>
        </div>

        <SiteHeader />
        <TravelSteps current={3} done={pickedTransport ? [1, 2] : [1]} />

        <div className="mx-auto max-w-7xl pb-16 pt-8 sm:pt-10">
          <div className="mb-5" data-reveal="">
            <SceneBanner
              scene="stay"
              eyebrow={<><Sparkles className="h-3.5 w-3.5" /> مرحلهٔ اقامتگاه</>}
              title="شبی که برمی‌گردی، جایی برای برگشتن باشد"
              subtitle="هتل، سوئیت و اقامتگاه سنتی از چند منبع، با قیمت شب و فاصله از مقصد — همه در یک فهرست."
            />
          </div>
          <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} className="glass panel-edge overflow-hidden p-5 shadow-card sm:p-7">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_0%,rgba(6,182,212,0.13),transparent_45%)]" />
            <div className="relative">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <span className="chip border-cyan-500/30 bg-cyan-50 !text-cyan-700"><Sparkles className="h-3.5 w-3.5" />جستجوی زنده و مقایسه در ۶ منبع اقامت</span>
                  <h1 className="mt-4 text-2xl font-black leading-tight text-white sm:text-4xl">جایی برای <span className="gradient-text">استراحت و خاطره‌سازی</span></h1>
                  <p className="mt-3 flex flex-wrap items-center gap-2 text-xs leading-6 text-slate-400"><MapPin className="h-4 w-4 text-cyan-700" />مقصد: {city || travelData.destination || "انتخاب نشده"}{nights > 0 && ` · اقامت ${formatNumber(nights)} شب`} · {formatNumber(travelData.travelers + travelData.children + travelData.infants)} مسافر</p>
                </div>
                <div className="w-full lg:max-w-sm">
                  <TripReminders compact className="mb-3" />
                  <BudgetBar
                    itemToman={accommodationCost}
                    itemLabel={selected ? `اقامت ${String(selected.name ?? "")}` : "این اقامتگاه"}
                    ticketToman={transportCost}
                    stayToman={accommodationCost}
                    /* The cheapest real room already on this page, if any. */
                    cheaperStayToman={cheapestRoom?.priceTotalToman || null}
                    cheaperStayLabel={cheapestRoom ? String(cheapestRoom.name || "") : null}
                  />
                </div>
              </div>

              <div className="mt-7 rounded-2xl border border-slate-900/[0.07] bg-white p-4 shadow-card sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-xs font-bold text-white"><WalletCards className="h-4 w-4 text-turquoise-700" />چقدر از بودجه برنامه‌ریزی شده</span>
                  <span className={`text-xs font-black ${remainingBudget < 0 ? "text-rose-600" : "text-emerald-600"}`}>{formatNumber(budgetPercent)}٪ از بودجه</span>
                </div>
                <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="سهم هزینه‌های برنامه‌ریزی‌شده از بودجهٔ کل" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(budgetPercent, 100)}>
                  <motion.div className={`h-full rounded-full ${remainingBudget < 0 ? "bg-rose-500" : "bg-emerald-400"}`} animate={{ width: `${Math.min(budgetPercent, 100)}%` }} />
                </div>
                <div className="mt-4 space-y-1.5">
                  {timing.issues
                    .filter((issue) => issue.tone !== "ok")
                    .map((issue) => (
                      <div
                        key={issue.title}
                        className={`rounded-xl border px-3 py-2 text-[10px] leading-6 ${
                          issue.tone === "problem"
                            ? "border-rose-400/30 bg-rose-400/[0.08] text-rose-700"
                            : "border-amber-300/25 bg-amber-300/[0.07] text-amber-700"
                        }`}
                      >
                        <b className="block text-[10.5px] font-black">{issue.title}</b>
                        {issue.body}
                      </div>
                    ))}
                </div>
                <div className="mt-4">
                  <TripCostTable breakdown={costs} title="جدول هزینهٔ سفر (همان جدول همهٔ صفحه‌ها)" footnote={costTableFootnote(costs)} />
                </div>
                <div className="mt-3">
                  <BudgetGauge gauge={gauge} title="کیلومترشمار بودجهٔ سفر" />
                </div>
                {robin ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-teal-500/25 bg-teal-50/70 px-3 py-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-teal-50"><Users className="h-3.5 w-3.5 text-teal-700" aria-hidden /></span>
                    <p className="min-w-0 flex-1 text-[10px] leading-6 text-teal-800">{robin.text}</p>
                    <button
                      type="button"
                      onClick={applyRobin}
                      className="rounded-full border border-teal-500/40 bg-teal-100 px-2.5 py-1 text-[10.5px] font-bold text-teal-800 transition hover:bg-teal-100"
                    >
                      همین را انتخاب کن
                    </button>
                  </div>
                ) : null}
                <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[10.5px] leading-6 text-slate-300">
                  بودجهٔ سفر که خودت گفتی <b className="text-cyan-700">{formatToman(totalBudget)}</b> است؛
                  بعد از بلیت، غذا و خرج روزانه، <b className={stayBudget.remaining > 0 ? "text-emerald-600" : "text-rose-600"}>{formatToman(Math.max(0, stayBudget.remaining))}</b> برای اقامت مانده
                  (پول غذا {formatToman(stayBudget.food)} برای {formatNumber(stayBudget.travellers)} نفر و {formatNumber(stayBudget.days)} روز با نرخ {formatToman(1_000_000)} هر نفر هر روز).
                </p>
                {remainingBudget < 0 && <p className="mt-3 flex items-center gap-2 text-[11px] text-rose-600"><CircleAlert className="h-4 w-4 shrink-0" />هزینه‌ها از بودجه بیشتر شده؛ اقامت اقتصادی‌تری انتخاب کنید یا بودجه را افزایش دهید.</p>}
              </div>
            </div>
          </motion.section>

          {/* The real price history of this city and these nights. */}
          {priceTrend ? (
            <div className="mt-6">
              <PriceWatch trend={priceTrend} />
            </div>
          ) : null}

          {/* The companion's own pick, made over the real rooms on this page. */}
          {groups.length ? (
            <div className="mt-6">
              <CompanionAdvice
                stage="accommodation"
                ticketToman={transportCost}
                stayToman={0}
                options={groups.slice(0, 14).map((group) => ({
                  id: group.offers[0].id,
                  title: group.offers[0].name,
                  priceToman: group.offers[0].priceTotalToman,
                  detail: [group.offers[0].typeLabel, group.offers[0].rating ? `امتیاز ${group.offers[0].rating}` : "", `${nights || 1} شب`]
                    .filter(Boolean)
                    .join(" · "),
                }))}
                onPick={(id) => {
                  const offer = groups.flatMap((group) => group.offers).find((item) => item.id === id);
                  if (offer) selectOffer(offer);
                }}
              />
            </div>
          ) : null}

          <section className="mt-8 text-center">
            <h2 className="text-xl font-black text-white sm:text-2xl">برای اقامت در این سفر چه برنامه‌ای داری؟</h2>
            <div className="mx-auto mt-5 inline-flex max-w-full flex-col gap-2 rounded-2xl border border-white/10 bg-white/5 p-1.5 sm:flex-row">
              {([
                { value: "search" as const, label: "جستجوی اقامتگاه" },
                { value: "reserved" as const, label: "از قبل رزرو کردم" },
                { value: "skipped" as const, label: "بدون اقامتگاه" },
              ]).map((option) => (
                <button key={option.value} type="button" onClick={() => option.value === "search" ? returnToSearch() : chooseStatus(option.value)} aria-pressed={choice === option.value} className={`rounded-xl px-5 py-3 text-xs font-bold transition ${choice === option.value ? "bg-gradient-to-l from-cyan-400 to-sky-500 text-slate-950 shadow-glow" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>{option.label}</button>
              ))}
            </div>
          </section>

          <AnimatePresence mode="wait">
            {choice === "reserved" || choice === "skipped" ? (
              <motion.section key={choice} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="glass mx-auto mt-8 max-w-3xl p-8 text-center sm:p-12">
                <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-600"><Check className="h-7 w-7" /></span>
                <h2 className="mt-5 text-2xl font-black text-white">{choice === "reserved" ? "اقامتگاهت آماده است" : "این سفر بدون رزرو اقامتگاه ادامه دارد"}</h2>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-8 text-slate-400">هزینهٔ اقامت صفر ثبت شد و هزینهٔ حمل‌ونقل همچنان در بودجه لحاظ می‌شود. این تصمیم هنگام بازگشت به مراحل قبل حفظ خواهد شد.</p>
                <button type="button" onClick={returnToSearch} className="btn-ghost mt-6 !py-2.5 text-xs">جستجوی اقامتگاه</button>
              </motion.section>
            ) : (
              <motion.div key="search" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <section className="glass relative z-30 mt-8 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="text-lg font-black text-white">جستجوی دقیق و مقایسهٔ اقامت</h2><p className="mt-1 text-[11px] text-slate-500">قیمت کل هر منبع جداگانه است؛ مبنای مالیات و نیاز به تأیید مجدد ظرفیت روی همان کارت نوشته می‌شود.</p></div>
                    <div className="flex rounded-xl border border-white/10 bg-white/5 p-1">
                      <button type="button" onClick={() => changeKind("hotel")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${kind === "hotel" ? "bg-cyan-300 text-slate-950" : "text-slate-400"}`}><HotelIcon className="h-4 w-4" />هتل</button>
                      <button type="button" onClick={() => changeKind("stay")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${kind === "stay" ? "bg-cyan-300 text-slate-950" : "text-slate-400"}`}><House className="h-4 w-4" />ویلا و اقامتگاه</button>
                    </div>
                  </div>

                  <div className="relative z-40 mt-5 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
                    <div className="glass-soft p-4">
                      {/*
                        «همان لیستی که در انتخاب مبدأ و مقصد بود.»
                        A plain input with a datalist let the traveller type any
                        string at all — «رشتت» searched and returned nothing —
                        and showed a browser menu that looks nothing like the
                        rest of the site. This is the same searchable combobox
                        the origin/destination step uses, with the same cities
                        in the same order.
                      */}
                      <CityCombobox
                        label="مقصد اقامت"
                        value={city}
                        cities={accommodationCities}
                        placeholder="مثلاً مشهد، ماسوله یا رامسر"
                        onChange={(item) => changeCity(item.name)}
                      />
                      <p className="mt-2 text-[10px] leading-5 text-slate-500">برای ویلا و بوم‌گردی می‌توانی نام روستا یا شهرهای نزدیک را هم بنویسی.</p>
                    </div>
                    <div className="glass-soft relative z-30 p-4"><PassengerSelector adults={travelData.travelers} children={travelData.children} infants={travelData.infants} onChange={changePassengers} /></div>
                  </div>

                  <div className="relative z-20 mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
                    <div className="glass-soft p-4"><JalaliRangeCalendar mode="stay" departureDate={checkIn} returnDate={checkOut} roundTrip onRoundTripChange={() => undefined} onChange={changeDate} /></div>
                    <div className="glass-soft p-4">
                      <span className="text-xs font-bold text-slate-300">سن کودکان و نوزادان</span>
                      {!travelData.children && !travelData.infants ? <p className="mt-4 rounded-xl bg-white/[0.035] p-3 text-[11px] leading-6 text-slate-400">کودک یا نوزادی ثبت نشده است. در صورت اضافه‌کردن، سن برای قیمت‌گذاری دقیق هتل ارسال می‌شود.</p> : (
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          {childAges.map((age, index) => <label key={`child-${index}`} className="text-[10px] text-slate-400">کودک {formatNumber(index + 1)}<select value={age} onChange={(event) => { setChildAges((current) => current.map((value, i) => i === index ? Number(event.target.value) : value)); resetResultsForCoreChange(); }} className="field mt-1 !py-2 text-xs">{Array.from({ length: 10 }, (_, i) => i + 2).map((value) => <option key={value} value={value}>{formatNumber(value)} سال</option>)}</select></label>)}
                          {infantAges.map((age, index) => <label key={`infant-${index}`} className="text-[10px] text-slate-400">نوزاد {formatNumber(index + 1)}<select value={age} onChange={(event) => { setInfantAges((current) => current.map((value, i) => i === index ? Number(event.target.value) : value)); resetResultsForCoreChange(); }} className="field mt-1 !py-2 text-xs">{[0, 1].map((value) => <option key={value} value={value}>{value === 0 ? "کمتر از ۱ سال" : "۱ سال"}</option>)}</select></label>)}
                        </div>
                      )}
                      <p className="mt-3 text-[10px] leading-5 text-slate-500">{checkIn && checkOut ? `${formatJalaliDate(checkIn)} تا ${formatJalaliDate(checkOut)} · ${formatNumber(nights)} شب` : "تاریخ‌ها را انتخاب کنید"}</p>
                    </div>
                  </div>

                  <button type="button" onClick={() => searchAccommodation()} disabled={loading || !isHydrated} className="btn-primary mt-5 w-full disabled:cursor-wait disabled:!bg-slate-400 disabled:!shadow-none">{loading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}{loading ? "در حال دریافت قیمت‌های واقعی…" : `جستجوی ${kind === "hotel" ? "هتل" : "ویلا و اقامتگاه"}`}</button>
                  {error && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-400/15 bg-rose-400/5 p-3 text-xs leading-6 text-rose-700"><CircleAlert className="mt-1 h-4 w-4 shrink-0" />{error}</p>}
                </section>

                {providerStatuses.length > 0 && (
                  <section className="glass mt-6 p-4 sm:p-5" aria-label="وضعیت منابع جستجو">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-black text-white">وضعیت زندهٔ منابع</h2>
                      <p className="text-[10px] text-slate-500">{offerCount ? `${formatNumber(offerCount)} پیشنهاد دریافت‌شده` : "جزئیات پاسخ هر منبع"}{deduplicatedCount ? ` · ${formatNumber(deduplicatedCount)} پیشنهاد تکراری در یک کارت` : ""}</p>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                      {providerStatuses.map((status) => (
                        <div key={status.provider} title={status.message || status.label} className={`rounded-xl border p-2.5 ${status.status === "ok" ? "border-emerald-400/15 bg-emerald-400/[0.045]" : status.status === "unavailable" ? "border-rose-400/15 bg-rose-400/[0.04]" : "border-white/10 bg-white/[0.025]"}`}>
                          <div className="flex items-center justify-between gap-1"><ProviderBadge provider={status.provider} /><span className={`text-[10px] font-bold ${status.status === "ok" ? "text-emerald-600" : status.status === "unavailable" ? "text-rose-600" : "text-slate-500"}`}>{status.status === "ok" ? `${formatNumber(status.count)} نتیجه` : status.status === "empty" ? "بدون نتیجه" : status.status === "not_supported" ? "نوع دیگر" : "در دسترس نیست"}</span></div>
                          {status.message && <p className="mt-2 text-[10px] leading-4 text-slate-500">{status.message}</p>}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {selected && (
                  <section className="glass mt-6 flex flex-col gap-4 border-emerald-400/25 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div><span className="flex items-center gap-2 text-xs font-bold text-emerald-600"><Check className="h-4 w-4" />اقامتگاه در برنامهٔ سفر ذخیره شده</span><div className="mt-3 flex flex-wrap items-center gap-2"><h3 className="text-lg font-black text-white">{String(selected.name)}</h3>{typeof selected.provider === "string" && <ProviderBadge provider={selected.provider as AccommodationOffer["provider"]} />}</div><p className="mt-1 text-[11px] text-slate-400">{formatNumber(Number(selected.nights) || 0)} شب · {formatToman(Number(selected.cost) || 0)}</p></div>
                    <div className="flex flex-wrap gap-2"><a href={String(selected.bookingUrl || "#")} target="_blank" rel="noreferrer noopener" className="btn-ghost !py-2.5 text-xs">مشاهده و رزرو<ExternalLink className="h-3.5 w-3.5" /></a><button type="button" onClick={clearSelection} className="btn-ghost !py-2.5 text-xs">لغو انتخاب</button></div>
                  </section>
                )}

                <div className="mt-8 grid items-start gap-6 lg:grid-cols-[280px_1fr]">
                  <aside className="glass p-5 lg:sticky lg:top-5">
                    <div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-base font-black text-white"><SlidersHorizontal className="h-5 w-5 text-cyan-700" />فیلترها</h2><button type="button" onClick={resetFilters} className="text-[10px] text-slate-500 hover:text-cyan-700">پاک‌کردن</button></div>
                    <label className="mt-6 block border-b border-white/5 pb-6"><span className="flex items-center justify-between gap-2 text-xs font-bold text-slate-300"><span>حداکثر قیمت کل</span><b className="text-cyan-700">{formatCompact(maxTotalPrice)}</b></span><input dir="ltr" type="range" min="1000000" max="100000000" step="1000000" value={maxTotalPrice} onChange={(event) => setMaxTotalPrice(Number(event.target.value))} className="mt-4 w-full accent-cyan-400" aria-label="حداکثر قیمت کل اقامت" /></label>
                    <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-cyan-400/10 bg-cyan-400/5 p-3"><input type="checkbox" checked={budgetOnly} onChange={(event) => setBudgetOnly(event.target.checked)} className="mt-1 h-4 w-4 accent-cyan-400" /><span><b className="block text-[11px] text-cyan-800">فقط داخل بودجهٔ باقی‌مانده</b><small className="mt-1 block text-[10px] leading-5 text-slate-500">سقف: {formatToman(Math.max(0, beforeAccommodation))}</small></span></label>
                    <FilterSelect label="حداقل امتیاز مسافران" value={String(minRating)} onChange={(next) => setMinRating(Number(next))} options={[{ value: "0", label: "همه امتیازها" }, { value: "3", label: "۳ به بالا" }, { value: "4", label: "۴ به بالا" }, { value: "4.5", label: "۴٫۵ به بالا" }]} />
                    {kind === "hotel" ? <>
                      <FilterSelect label="حداقل ستاره هتل" value={String(minStars)} onChange={(next) => setMinStars(Number(next))} options={[{ value: "0", label: "همه هتل‌ها" }, ...[2, 3, 4, 5].map((value) => ({ value: String(value), label: `${formatNumber(value)} ستاره به بالا` }))]} />
                      <FilterSelect label="امکانات" value={amenity} onChange={setAmenity} options={[{ value: "all", label: "همه امکانات" }, { value: "breakfast", label: "صبحانه" }, { value: "wifi", label: "اینترنت / WiFi" }, { value: "pool", label: "استخر" }, { value: "parking", label: "پارکینگ" }]} />
                    </> : <FilterSelect label="نوع اقامتگاه" value={stayType} onChange={setStayType} options={[{ value: "all", label: "همه" }, ...STAY_TYPE_FILTERS.map((item) => ({ value: item.key, label: item.label }))]} />}
                    <FilterSelect
                      label="مرتب‌سازی"
                      value={sort}
                      onChange={(next) => setSort(next as StaySort)}
                      options={[
                        { value: "cheapest", label: "کم‌ترین قیمت" },
                        { value: "priciest", label: "بیشترین قیمت" },
                        { value: "rating", label: "بالاترین امتیاز مسافران" },
                        { value: "luxury", label: "لوکس‌ترین (بیشترین ستاره)" },
                        { value: "reviews", label: "پرتعدادترین نظر" },
                      ]}
                    />
                  </aside>

                  <section>
                    <div className="glass mb-5 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-700/70" />
                        <input
                          type="search"
                          value={nameQuery}
                          onChange={(event) => setNameQuery(event.target.value)}
                          placeholder="جستجو در همین نتایج: نام هتل یا اقامتگاه…"
                          aria-label="جستجوی نام اقامتگاه در نتایج"
                          className="field !py-2.5 pr-11 text-xs"
                        />
                      </div>
                      {nameQuery && (
                        <button type="button" onClick={() => setNameQuery("")} className="btn-ghost shrink-0 !px-4 !py-2.5 text-[11px]">
                          <RotateCcw className="h-3.5 w-3.5" />پاک‌کردن جستجو
                        </button>
                      )}
                    </div>
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black text-white">اقامتگاه‌های واقعی {resolvedCity || city}</h2><p className="mt-1 text-xs text-slate-500">{groups.length ? `${formatNumber(filteredGroups.length)} اقامتگاه از ${formatNumber(groups.length)} نتیجهٔ یکتا · ${formatNumber(offerCount)} پیشنهاد منابع${found > offerCount ? ` · ${formatNumber(found)} مورد اعلام‌شده در منابع` : ""}` : "قیمت‌ها همین حالا از منابع زنده خوانده می‌شود"}</p></div>{fetchedAt && <span
                      className={`chip ${
                        freshness?.stale
                          ? "border-rose-400/25 bg-rose-400/10 !text-rose-700"
                          : freshness?.ageing
                            ? "border-amber-400/25 bg-amber-400/10 !text-amber-700"
                            : "border-emerald-400/20 bg-emerald-400/10 !text-emerald-700"
                      }`}
                      title={freshness?.stale ? "این یک نسخهٔ ذخیره‌شده است، نه پاسخ همین لحظه." : "زمان دریافت این قیمت‌ها"}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {freshness ? freshness.label : `به‌روزرسانی ${new Date(fetchedAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}`}
                      {fromSavedCopy && !freshness ? " · از نسخهٔ ذخیره‌شده" : ""}
                    </span>}
                    {fetchedAt && (fromSavedCopy || freshness?.ageing || freshness?.stale) && (
                      <button type="button" onClick={() => searchAccommodation(true)} disabled={loading} className="text-[10px] font-bold text-cyan-700 underline decoration-dotted underline-offset-4 hover:text-cyan-700 disabled:opacity-50">
                        {loading ? "در حال دریافت…" : "دریافت قیمت تازه از منابع"}
                      </button>
                    )}
                    </div>

                    {selectionMissing && selected ? (
                      <p className="mb-4 rounded-2xl border border-cyan-300/25 bg-cyan-300/[0.07] px-4 py-3 text-[11px] leading-6 text-cyan-800">
                        <b className="font-black">«{String(selected.name || "")}»</b> هنوز برای این سفر انتخاب شده است، ولی در این جست‌وجو نیامد — منبع آن را برای این تاریخ در فهرستش نگذاشته. انتخاب تو را عوض نکردم؛ اگر می‌خواهی اتاق دیگری بگیری، یکی از کارت‌های زیر را انتخاب کن.
                      </p>
                    ) : null}
                    {fallbackNote ? (
                      <p className="mb-4 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] px-4 py-3 text-[11px] leading-6 text-amber-700">
                        {fallbackNote}
                      </p>
                    ) : null}
                    {!loading && recommendation.option && filteredGroups.length ? (
                      <div className={`mb-5 rounded-2xl border p-4 ${recommendation.fits ? "border-emerald-400/25 bg-emerald-400/[0.06]" : "border-turquoise-400/30 bg-turquoise-400/[0.06]"}`}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-[14rem] flex-1">
                            <p className="flex items-center gap-2 text-xs font-black text-white"><Sparkles className="h-4 w-4 text-emerald-600" />پیشنهاد سفرینو برای اقامت</p>
                            <p className="mt-2 text-[11px] leading-6 text-slate-300">
                              {recommendation.reason} بعد از حمل‌ونقل، حدود {formatToman(Math.max(0, stayBudget.remaining))} از بودجه برای اقامت مانده است؛ غذا و خرج روزانه از این عدد جدا حساب شده.
                            </p>
                          </div>
                          {(() => {
                            /** The suggestion is only advice; the traveller presses the button. */
                            const suggested = filteredGroups.flatMap((group) => group.offers).find((row) => row.id === recommendation.option?.id);
                            if (!suggested) return null;
                            const already = selectedId === suggested.id;
                            return (
                              <button
                                type="button"
                                onClick={() => selectOffer(suggested)}
                                aria-pressed={already}
                                className={`shrink-0 rounded-xl px-3 py-2 text-[10.5px] font-extrabold transition ${already ? "bg-emerald-300 text-slate-950" : "border border-emerald-300/40 bg-emerald-400/15 text-emerald-700 hover:bg-emerald-400/25"}`}
                              >
                                {already ? "انتخاب شد" : "همین اقامتگاه را انتخاب کن"}
                              </button>
                            );
                          })()}
                        </div>
                        <p className="mt-1.5 text-[10px] leading-5 text-slate-500">هیچ اقامتگاهی خودکار انتخاب نمی‌شود؛ انتخاب را خودت تأیید می‌کنی.</p>
                      </div>
                    ) : null}
                    {loading ? <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="glass h-[29rem] animate-pulse p-5"><div className="h-52 rounded-2xl bg-white/5" /><div className="mt-5 h-5 w-2/3 rounded bg-white/5" /><div className="mt-3 h-4 w-1/2 rounded bg-white/5" /></div>)}</div> : filteredGroups.length ? (
                      <motion.div layout className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                        <AnimatePresence mode="popLayout">{shownGroups.map((group, index) => (
                          <AccommodationCard key={group.id} group={group} index={index} nights={nights} selectedId={selectedId} recommendedId={recommendation.option?.id} recommendReason={recommendation.reason} people={Math.max(1, travelData.travelers + travelData.children)} onSelect={selectOffer} onClear={clearSelection} detailQuery={`?kind=${kind}&city=${encodeURIComponent(city)}&checkIn=${checkIn}&checkOut=${checkOut}&adults=${travelData.travelers}`} roomBudget={stayBudget.remaining} />
                        ))}</AnimatePresence>
                        {uniqueGroups.length > shownGroups.length ? (
                          <div className="glass col-span-full flex flex-wrap items-center justify-between gap-3 p-4">
                            <p className="text-[11px] leading-6 text-slate-400">
                              {formatNumber(shownGroups.length)} از {formatNumber(uniqueGroups.length)} اقامتگاه نشان داده شده — بقیه حذف نشده‌اند، فقط هنوز رسم نشده‌اند.
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setVisibleCount((count) => count + 12)}
                                className="rounded-xl border border-cyan-500/40 bg-cyan-400/15 px-4 py-2 text-[11px] font-extrabold text-cyan-800 transition hover:bg-cyan-400/25"
                              >
                                ۱۲ اقامتگاه بعدی
                              </button>
                              <button
                                type="button"
                                onClick={() => setVisibleCount(uniqueGroups.length)}
                                className="rounded-xl px-3 py-2 text-[11px] font-bold text-slate-400 transition hover:text-white"
                              >
                                همه را نشان بده
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </motion.div>
                    ) : groups.length ? <div className="glass p-10 text-center"><SlidersHorizontal className="mx-auto h-8 w-8 text-slate-600" /><h3 className="mt-4 text-lg font-black text-white">اقامتگاهی با این فیلترها پیدا نشد</h3><p className="mt-2 text-xs text-slate-500">سقف قیمت یا فیلتر امتیاز را تغییر بده.</p><button type="button" onClick={resetFilters} className="btn-ghost mt-5 !py-2.5 text-xs"><RotateCcw className="h-4 w-4" />پاک‌کردن فیلترها</button></div> : !loading && fetchedAt && !error ? <div className="glass p-10 text-center"><Building2 className="mx-auto h-8 w-8 text-slate-600" /><h3 className="mt-4 text-lg font-black text-white">برای این تاریخ و مسافران گزینه‌ای با قیمت پیدا نشد</h3><p className="mt-2 text-xs leading-6 text-slate-500">تاریخ، نوع اقامت یا مقصد نزدیک را تغییر بده؛ سفرینو قیمت جایگزین نمی‌سازد.</p></div> : <div className="glass p-10 text-center"><BedDouble className="mx-auto h-10 w-10 text-cyan-700/50" /><h3 className="mt-4 text-lg font-black text-white">هتل، ویلا یا سوئیت واقعی پیدا کن</h3><p className="mx-auto mt-2 max-w-md text-xs leading-7 text-slate-500">مقصد و تاریخ از مراحل قبل آمده است؛ قیمت‌ها به‌صورت خودکار از منابع زنده خوانده می‌شود.</p></div>}
                  </section>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <NextStepBar
            summary={
              choice === "reserved"
                ? "اقامت از قبل رزرو شده · هزینهٔ اقامت صفر"
                : choice === "skipped"
                  ? "سفر بدون اقامتگاه · هزینهٔ اقامت صفر"
                  : selected
                    ? `${String(selected.name)} · ${formatToman(accommodationCost)} برای ${formatNumber(nights)} شب`
                    : "هنوز اقامتگاهی انتخاب نشده"
            }
            hint={
              choice === "reserved" || choice === "skipped"
                ? "با این انتخاب، برنامه و بودجهٔ نهایی ساخته می‌شود."
                : selected
                  ? `بعد از اقامت، حدود ${formatToman(Math.max(0, totalBudget - totalSpent - stayBudget.food - stayBudget.activities - stayBudget.localTransport))} برای غذا و خرج روزانه می‌ماند.`
                  : "یک اقامتگاه انتخاب کن، یا «از قبل رزرو کردم» / «بدون اقامتگاه» را بزن."
            }
            ready={choice !== "search" || Boolean(selected)}
            blockedNote="برای ادامه، یکی از اقامتگاه‌ها را انتخاب کن."
            href="/plan"
            ctaLabel="ادامه به برنامهٔ سفر"
            secondary={{ label: "بدون اقامتگاه ادامه بده", onClick: () => chooseStatus("skipped") }}
          />

          {/*
            This page used to close with the *same* offer three times over: the
            NextStepBar above, then a big card that repeated it, then a paragraph
            that repeated the card. A traveller scrolling to the end read one
            sentence three times. The bar is the only one that is interactive, so
            it is the only one that stayed.
          */}
        </div>
      </main>
    </MotionConfig>
  );
}
