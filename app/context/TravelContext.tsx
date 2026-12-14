"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { detectBrowserCity, readSavedOrigin, saveOrigin } from "@/lib/visitor-city";
import { isKnownIranianCity } from "@/lib/start-flow";

export type TravelData = {
  origin: string;
  destination: string;
  budget: number;
  days: number;
  departureDate: string;
  returnDate: string;
  travelers: number;
  children: number;
  infants: number;
  tripStyle: string;
  quizResult: string;
  quizStep: number;
  quizAnswers: Record<string, string>;
  /** The vehicle the traveller asked for in the quiz — the transport step opens on it. */
  preferredMode: string;
  /** The tastes read from the quiz / their own words, strongest first. */
  tasteMoods: string[];
  transport: Record<string, unknown> | null;
  accommodation: Record<string, unknown> | null;
};

type TravelContextValue = {
  travelData: TravelData;
  setTravelData: Dispatch<SetStateAction<TravelData>>;
  resetTravelData: () => void;
  isHydrated: boolean;
};

const STORAGE_KEY = "safarino-travel-data-v1";
/**
 * «مبدأ را از خودِ دستگاه بردار، نه از عادتِ کد.»
 *
 * The initial state used Tehran, so before anything was read from storage or
 * from the browser's location the whole site already believed the traveller was
 * in Tehran — and a page that rendered during that instant said so. The origin
 * now starts empty, is filled from the saved trip, then from the device's
 * location (see `lib/visitor-city.ts`), and only ever names a city that is real
 * and really selected.
 */
const INITIAL_DATA: TravelData = {
  origin: "",
  destination: "",
  budget: 15,
  days: 3,
  departureDate: "",
  returnDate: "",
  travelers: 2,
  children: 0,
  infants: 0,
  tripStyle: "",
  quizResult: "",
  quizStep: 0,
  quizAnswers: {},
  preferredMode: "",
  tasteMoods: [],
  transport: null,
  accommodation: null,
};

const TravelContext = createContext<TravelContextValue | null>(null);

export function TravelProvider({ children }: { children: ReactNode }) {
  const [travelData, setTravelData] = useState<TravelData>(INITIAL_DATA);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<TravelData>;
        setTravelData((current) => ({
          ...current,
          ...parsed,
          quizAnswers: parsed.quizAnswers ?? {},
          transport: parsed.transport ?? null,
          accommodation: parsed.accommodation ?? null,
        }));
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(travelData));
    } catch {
      // The in-memory context still works when browser storage is unavailable.
    }
  }, [isHydrated, travelData]);

  /**
   * A chosen room follows the trip instead of being thrown away.
   *
   * It used to be *deleted* the moment the trip's dates, city or party changed —
   * which is the opposite of what a traveller wants: moving the trip by two days
   * made a hand-picked hotel vanish silently and the next phase looked empty.
   * The room is now re-dated to the trip it belongs to, and re-priced from its
   * own nightly rate when the number of nights really changed. Nothing is
   * invented: a room without a nightly rate keeps its own total untouched.
   *
   * Moving to a *different city* is the one case where the room cannot follow;
   * the accommodation page itself says so and offers the search for the new city,
   * so no choice is dropped behind the traveller's back here either.
   */
  useEffect(() => {
    if (!isHydrated) return;
    setTravelData((current) => {
      const saved = current.accommodation;
      if (!saved || saved.status !== "selected") return current;
      const departureDate = current.departureDate || "";
      const returnDate = current.returnDate || "";
      const nightsFromDates =
        departureDate && returnDate && returnDate > departureDate
          ? Math.round((Date.parse(`${returnDate}T00:00:00Z`) - Date.parse(`${departureDate}T00:00:00Z`)) / 86_400_000)
          : null;
      const nightly = Number(saved.pricePerNightToman);
      const nextNights = nightsFromDates && nightsFromDates > 0 ? nightsFromDates : Number(saved.nights);
      const repriced =
        Number.isFinite(nightly) && nightly > 0 && Number.isFinite(nextNights) && nextNights > 0
          ? Math.round(nightly * nextNights)
          : Number(saved.cost);
      const nextCheckIn = departureDate || String(saved.checkIn || "");
      const nextCheckOut = returnDate || String(saved.checkOut || "");
      const same =
        nextCheckIn === String(saved.checkIn || "") &&
        nextCheckOut === String(saved.checkOut || "") &&
        (Number.isFinite(nextNights) ? nextNights : saved.nights) === saved.nights &&
        (Number.isFinite(repriced) ? repriced : saved.cost) === saved.cost;
      if (same) return current;
      return {
        ...current,
        accommodation: {
          ...saved,
          checkIn: nextCheckIn,
          checkOut: nextCheckOut,
          nights: Number.isFinite(nextNights) ? nextNights : saved.nights,
          cost: Number.isFinite(repriced) ? repriced : saved.cost,
        },
      };
    });
  }, [isHydrated, travelData.departureDate, travelData.returnDate, setTravelData]);

  /**
   * «اگر مبدأ را از قبل ندانیم، از دستگاه می‌پرسیم — یک بار.»
   *
   * The site runs on a phone in a pocket, and the traveller should not have to
   * type the city they are sitting in. The browser's location is asked once,
   * only when nothing is stored yet, and the answer is remembered on this device
   * only. A refusal, a timeout or a city we do not know all leave the origin
   * empty — the site then asks instead of guessing, which is the point.
   */
  useEffect(() => {
    if (!isHydrated) return;
    if (travelData.origin && travelData.origin.trim()) return;
    let cancelled = false;
    void (async () => {
      try {
        const saved = readSavedOrigin();
        const city = saved || (await detectBrowserCity());
        if (cancelled || !city) return;
        if (!isKnownIranianCity(city)) return;
        setTravelData((current) => (current.origin && current.origin.trim() ? current : { ...current, origin: city }));
        saveOrigin(city);
      } catch {
        // Location is a convenience; the origin field stays empty and editable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isHydrated, travelData.origin, setTravelData]);

  const resetTravelData = useCallback(() => {
    setTravelData(INITIAL_DATA);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
  }, []);

  const value = useMemo(
    () => ({ travelData, setTravelData, resetTravelData, isHydrated }),
    [isHydrated, resetTravelData, travelData],
  );

  return <TravelContext.Provider value={value}>{children}</TravelContext.Provider>;
}

export function useTravel() {
  const context = useContext(TravelContext);
  if (!context) throw new Error("useTravel must be used inside TravelProvider");
  return context;
}
