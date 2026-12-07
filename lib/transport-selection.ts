/**
 * «چه وسیله‌ای واقعاً انتخاب شده؟» — one honest answer for every page.
 *
 * The transport choice travels through the browser (localStorage + the shared
 * TravelContext), so a leftover pick from an earlier visit can survive long
 * after the traveller has moved on. Showing «سفر با پراید» to somebody who
 * asked for a train is exactly the kind of lie this file exists to stop: a
 * stored transport is only trusted when it is a complete, known selection.
 */

import { LEG_LABELS, legBookCost, legBookCount, readLegBook, type LegSelection } from "./transport-legs";

export const TRANSPORT_MODES = ["plane", "train", "bus", "car"] as const;
export type TransportModeId = (typeof TRANSPORT_MODES)[number];

export const TRANSPORT_MODE_TITLES: Record<TransportModeId, string> = {
  plane: "هواپیما",
  train: "قطار",
  bus: "اتوبوس",
  car: "ماشین شخصی",
};

export type ChosenTransport = {
  mode: TransportModeId;
  modeLabel: string;
  /**
   * What the whole transport choice costs: both legs on a round trip, one leg on
   * a one-way trip. This is the number every later page must price with.
   */
  cost: number;
  /** What to show next to the price: the operator, the car name, the service. */
  title: string;
  provider: string;
  providerLabel: string;
  bookingUrl: string;
  /** Departure clock of the outbound leg. */
  departure: string;
  /** Arrival clock of the last leg the traveller chose (the return, when there is one). */
  arrival: string;
  fetchedAt: string;
  /** The outbound leg only — the object later pages read when they mean «the first ticket». */
  raw: Record<string, unknown>;
  /** The real, independent legs. `return` is `null` whenever the traveller did not pick one. */
  legs: { outbound: ChosenLeg | null; return: ChosenLeg | null };
  /** How many legs are really chosen: 0, 1 or 2. */
  legCount: number;
};

export type ChosenLeg = {
  leg: "outbound" | "return";
  label: string;
  mode: TransportModeId;
  modeLabel: string;
  cost: number;
  title: string;
  providerLabel: string;
  bookingUrl: string;
  departure: string;
  arrival: string;
  /** The trip date this leg was read for; empty on a selection made before dates were kept. */
  date: string;
  raw: Record<string, unknown>;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Reads a stored transport and returns it only when it is a real, complete
 * selection. Anything else — another vehicle's leftovers, a zero price, a mode
 * nobody knows — comes back as `null`, and the interface says «انتخاب نشده»
 * instead of inventing a trip.
 *
 * A round trip is stored as two independent legs (`outbound` / `return`). The
 * ticket of one leg never cancels the other, so the answer is still a real
 * choice as soon as *one* leg exists — and its `cost` is the sum of both.
 * Older payloads (a single ticket, written before legs existed) are read as an
 * outbound leg and keep working untouched.
 */
export function chosenTransport(raw: unknown): ChosenTransport | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const book = readLegBook(data);
  const fromBook = book.outbound || book.return;
  if (!fromBook) {
    // Not a book — fall back to the flat, pre-round-5x payload.
    const mode = text(data.vehicleId) as TransportModeId;
    if (!TRANSPORT_MODES.includes(mode)) return null;
    const cost = Number(data.cost);
    if (!Number.isFinite(cost) || cost <= 0) return null;
    return flatChoice(data, mode, cost);
  }

  const outbound = book.outbound ? legChoice("outbound", book.outbound) : null;
  const returning = book.return ? legChoice("return", book.return) : null;
  const lastLeg = returning || outbound!;
  const cost = legBookCost(book);
  const first = outbound || returning!;

  return {
    mode: first.mode,
    modeLabel: first.modeLabel,
    cost,
    // On a round trip the headline names both legs, so no page can price two
    // tickets and call it one.
    title:
      outbound && returning
        ? `${outbound.title} · برگشت ${returning.title}`.trim()
        : lastLeg.title,
    provider: lastLeg.providerLabel,
    providerLabel: lastLeg.providerLabel,
    bookingUrl: first.bookingUrl,
    departure: outbound?.departure || "",
    arrival: lastLeg.arrival,
    fetchedAt: text(first.raw.fetchedAt) || text((data as Record<string, unknown>).fetchedAt),
    raw: first.raw,
    legs: { outbound, return: returning },
    legCount: legBookCount(book),
  };
}

function legChoice(leg: "outbound" | "return", selection: LegSelection): ChosenLeg {
  const mode = selection.vehicleId;
  const offerTitle = text(selection.offerTitle);
  const carName = text(selection.carName);
  const providerLabel = text(selection.providerLabel);
  const title =
    mode === "car"
      ? carName || offerTitle || "محاسبهٔ کامل خودرو"
      : offerTitle || providerLabel || TRANSPORT_MODE_TITLES[mode];
  const details = selection.details && typeof selection.details === "object" ? selection.details : {};
  return {
    leg,
    label: LEG_LABELS[leg],
    mode,
    modeLabel: TRANSPORT_MODE_TITLES[mode],
    cost: Math.round(selection.cost),
    title,
    providerLabel,
    bookingUrl: text(selection.bookingUrl),
    departure: text(details.departure) || "",
    arrival: text(details.arrival) || "",
    date: text(selection.date),
    raw: selection as unknown as Record<string, unknown>,
  };
}

/** The single-ticket shape, kept so a payload written before legs still reads. */
function flatChoice(data: Record<string, unknown>, mode: TransportModeId, cost: number): ChosenTransport {
  const offerTitle = text(data.offerTitle);
  const carName = text(data.carName);
  const providerLabel = text(data.providerLabel);
  const title =
    mode === "car"
      ? carName || offerTitle || "محاسبهٔ کامل خودرو"
      : offerTitle || providerLabel || TRANSPORT_MODE_TITLES[mode];
  const details = data.details && typeof data.details === "object" ? (data.details as Record<string, unknown>) : {};

  return {
    mode,
    modeLabel: TRANSPORT_MODE_TITLES[mode],
    cost: Math.round(cost),
    title,
    provider: text(data.provider),
    providerLabel,
    bookingUrl: text(data.bookingUrl),
    departure: text(details.departure) || text(data.departure),
    arrival: text(details.arrival) || text(data.arrival),
    fetchedAt: text(data.fetchedAt),
    raw: data,
    legs: {
      outbound: {
        leg: "outbound",
        label: LEG_LABELS.outbound,
        mode,
        modeLabel: TRANSPORT_MODE_TITLES[mode],
        cost: Math.round(cost),
        title,
        providerLabel,
        bookingUrl: text(data.bookingUrl),
        departure: text(details.departure) || text(data.departure),
        arrival: text(details.arrival) || text(data.arrival),
        date: "",
        raw: data,
      },
      return: null,
    },
    legCount: 1,
  };
}

/** A one-line label such as «قطار · ایران‌تور · ۱٫۷۵۶٫۵۰۰ تومان». */
export function transportHeadline(choice: ChosenTransport): string {
  const money = `${new Intl.NumberFormat("fa-IR").format(choice.cost)} تومان`;
  const what = choice.mode === "car" ? `ماشین شخصی · ${choice.title}` : `${choice.modeLabel}${choice.title && choice.title !== choice.modeLabel ? ` · ${choice.title}` : ""}`;
  return `${what} · ${money}`;
}

/**
 * One line per chosen leg, for the pages that must show the return ticket beside
 * the outbound one instead of pretending there is a single «ticket».
 *
 * Nothing here invents a leg: a one-way trip answers with one row.
 */
export function transportLegLines(choice: ChosenTransport): string[] {
  const money = (value: number) => `${new Intl.NumberFormat("fa-IR").format(Math.round(value))} تومان`;
  const rows: string[] = [];
  if (choice.legs.outbound) {
    rows.push(`${LEG_LABELS.outbound} · ${choice.legs.outbound.title} · ${money(choice.legs.outbound.cost)}`);
  }
  if (choice.legs.return) {
    rows.push(`${LEG_LABELS.return} · ${choice.legs.return.title} · ${money(choice.legs.return.cost)}`);
  }
  return rows;
}
