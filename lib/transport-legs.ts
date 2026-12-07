/**
 * «رفت و برگشت، دو انتخاب جدا» — a round trip is two independent decisions.
 *
 * The traveller's rule, in their own words: «اصلاً بلیط‌های رفت و برگشت ربطی به
 * هم نداره». Picking the return ticket must never cancel the outbound one, and
 * picking a second outbound must replace only the outbound — the last click for
 * *that* leg wins, and the other leg is not theirs to touch.
 *
 * The site used to keep one slot for «the ticket». Choosing a return row wrote
 * over the outbound choice, which is exactly the report that started this round:
 * the outbound looked cancelled the moment the return was picked.
 *
 * So the choice is a *book* with two pages, and every function here touches one
 * page only. Two more rules come with it:
 *
 *  - every leg remembers the date it was read for, because a train for the 17th
 *    is not a train for the 22nd. When the trip's dates move, a leg whose date
 *    no longer matches is not silently kept (and not silently deleted either —
 *    the caller is told exactly which leg was dropped and why);
 *  - a leg that was never chosen stays empty. Skipping the return ticket is a
 *    real decision, and the trip is not «incomplete» because of it.
 */

import type { TransportModeId } from "./transport-selection";

export type JourneyLeg = "outbound" | "return";

export const LEG_LABELS: Record<JourneyLeg, string> = {
  outbound: "رفت",
  return: "برگشت",
};

/** One leg's real choice, in the same shape the pages already read. */
export type LegSelection = {
  /** The stored mode id (`plane` / `train` / `bus` / `car`). */
  vehicleId: TransportModeId;
  cost: number;
  unitPrice?: number;
  offerId?: string;
  offerTitle?: string;
  provider?: string;
  providerLabel?: string;
  bookingUrl?: string;
  fetchedAt?: string;
  carName?: string;
  details?: Record<string, unknown>;
  /**
   * The trip date this leg was read for (ISO `YYYY-MM-DD`).
   *
   * A ticket is inventory for one day. Without the date, a trip whose departure
   * moved from the 17th to the 22nd kept a ticket that no longer exists, and the
   * plan priced a journey nobody could take. Selections made before this field
   * existed simply carry no date — they are kept (there is no evidence against
   * them) and the card says «تاریخ ثبت نشده» instead of guessing.
   */
  date?: string;
};

export type LegBook = {
  outbound: LegSelection | null;
  /** The return leg — `null` is a normal state, not a missing step. */
  return: LegSelection | null;
};

export const EMPTY_LEG_BOOK: LegBook = { outbound: null, return: null };

const MODES: TransportModeId[] = ["plane", "train", "bus", "car"];

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * A leg is trusted only when it is a complete, known selection.
 *
 * Same contract as `chosenTransport`: a mode nobody knows, a missing price or a
 * zero price is not a choice — it is a leftover, and the page must say
 * «انتخاب نشده» rather than invent a trip.
 */
export function readLeg(raw: unknown): LegSelection | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const vehicleId = cleanText(data.vehicleId) as TransportModeId;
  if (!MODES.includes(vehicleId)) return null;
  const cost = Number(data.cost);
  if (!Number.isFinite(cost) || cost <= 0) return null;
  const date = cleanText(data.date);
  return { ...(data as LegSelection), vehicleId, cost: Math.round(cost), ...(date ? { date } : {}) };
}

/**
 * Reads whatever is stored and answers with a two-legged book.
 *
 * A payload written before this round is a single ticket — and the only one it
 * can honestly be is the outbound. It is placed there, the return stays open,
 * and nothing is lost.
 */
export function readLegBook(raw: unknown): LegBook {
  if (!raw || typeof raw !== "object") return { ...EMPTY_LEG_BOOK };
  const data = raw as Record<string, unknown>;
  const looksLikeBook = "outbound" in data || "return" in data;
  if (!looksLikeBook) {
    return { outbound: readLeg(data), return: null };
  }
  return { outbound: readLeg(data.outbound), return: readLeg(data.return) };
}

/** Writes one leg and leaves the other exactly as it was. */
export function withLeg(book: LegBook, leg: JourneyLeg, selection: LegSelection | null): LegBook {
  const cleaned = selection ? readLeg(selection) : null;
  return leg === "outbound" ? { ...book, outbound: cleaned } : { ...book, return: cleaned };
}

/** Empties one leg only — the other keeps its ticket. */
export function withoutLeg(book: LegBook, leg: JourneyLeg): LegBook {
  return withLeg(book, leg, null);
}

/** Sum of what is really chosen: one leg, both legs, or nothing. */
export function legBookCost(book: LegBook): number {
  return (book.outbound?.cost || 0) + (book.return?.cost || 0);
}

export function legBookCount(book: LegBook): number {
  return (book.outbound ? 1 : 0) + (book.return ? 1 : 0);
}

export type LegReconcileInput = {
  departureDate: string;
  returnDate: string;
  /** The traveller's chosen length, used only to fill `days` when dates disagree. */
  days?: number;
};

export type LegReconcileResult = {
  book: LegBook;
  /** Legs removed because the trip's dates moved away from the day they were read for. */
  dropped: JourneyLeg[];
  /**
   * The trip's length in the traveller's own words: «۲۲ تا ۲۴ یعنی دو روز».
   * That is the number of nights, and it is the number every cost line and every
   * day of the plan is built from.
   */
  days: number | null;
};

/**
 * Keeps the book honest after the trip's dates have changed.
 *
 * Three cases, and they are deliberately not the same:
 *
 *  1. the leg carries a date that still matches its trip date → keep it;
 *  2. the leg carries a date that no longer matches → drop that leg *only*, and
 *     report it, because a ticket for another day is not this trip's ticket;
 *  3. the leg carries no date (a selection from before dates were recorded) →
 *     keep it. There is no evidence against it, and clearing a traveller's
 *     choice without proof is the exact failure this project keeps guarding.
 *
 * A return leg whose date is now before (or equal to) the departure is dropped
 * as well: it is not a journey any more.
 */
export function reconcileLegBook(book: LegBook, input: LegReconcileInput): LegReconcileResult {
  const departureDate = cleanText(input.departureDate);
  const returnDate = cleanText(input.returnDate);
  const dropped: JourneyLeg[] = [];
  /**
   * A return leg can also prove its own day through the clock the provider
   * published (`departure: "2026-12-14T08:30:00"`). A payload written before
   * dates were recorded per leg still says which day its ticket is for, and that
   * is enough to tell «this is the 24th's ticket» from «this was the 17th's».
   */
  const legDay = (leg: LegSelection | null) => {
    if (!leg) return "";
    if (leg.date) return leg.date;
    const clock = typeof leg.details?.departure === "string" ? leg.details.departure : "";
    return clock.length >= 10 ? clock.slice(0, 10) : "";
  };
  let next: LegBook = { ...book };

  if (next.outbound && departureDate) {
    const ownDay = legDay(next.outbound);
    if (ownDay && ownDay !== departureDate) {
      next = { ...next, outbound: null };
      dropped.push("outbound");
    }
  }

  const returnStillReal = Boolean(returnDate) && (!departureDate || returnDate > departureDate);
  if (next.return) {
    const ownDay = legDay(next.return);
    const movedAway = Boolean(ownDay) && Boolean(returnDate) && ownDay !== returnDate;
    if (!returnStillReal || movedAway) {
      next = { ...next, return: null };
      dropped.push("return");
    }
  }

  const days = nightsBetween(departureDate, returnDate);
  return { book: next, dropped, days };
}

/** Whole nights between two ISO dates, or `null` when the pair is not a journey. */
export function nightsBetween(departureDate: string, returnDate: string): number | null {
  if (!departureDate || !returnDate) return null;
  const from = Date.parse(`${departureDate}T00:00:00Z`);
  const to = Date.parse(`${returnDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return Math.round((to - from) / 86_400_000);
}

/** One readable line per chosen leg, for summaries that must not lie. */
export function legBookLines(book: LegBook): { leg: JourneyLeg; label: string; title: string; cost: number; date: string }[] {
  const rows: { leg: JourneyLeg; label: string; title: string; cost: number; date: string }[] = [];
  if (book.outbound) {
    rows.push({
      leg: "outbound",
      label: LEG_LABELS.outbound,
      title: book.outbound.offerTitle || book.outbound.carName || book.outbound.providerLabel || "",
      cost: book.outbound.cost,
      date: book.outbound.date || "",
    });
  }
  if (book.return) {
    rows.push({
      leg: "return",
      label: LEG_LABELS.return,
      title: book.return.offerTitle || book.return.carName || book.return.providerLabel || "",
      cost: book.return.cost,
      date: book.return.date || "",
    });
  }
  return rows;
}
