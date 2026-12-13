/**
 * «یک پیشنهاد ویژه، یک سفر واقعی» — a package link becomes the traveller's trip.
 *
 * The home page shows complete trips (a real outbound ticket, a real return
 * ticket, a real room, real dates). The owner's rule for this round: pressing
 * one of them must land the traveller straight on «برنامهٔ روزها» with *those*
 * exact things already chosen — and still editable from there.
 *
 * This file is the one place that turns a parsed link into the shape the rest of
 * the site reads, so the day-plan page does not have to re-invent the ticket and
 * the room. Two promises are encoded here:
 *
 *   1. both legs are carried, each from its own real fare — the return is never
 *      rebuilt from the outbound, because a round trip is two decisions;
 *   2. nothing is guessed: a leg that the link does not carry stays empty, and
 *      the traveller is offered a row to pick rather than a fake ticket.
 */

import type { TravelData } from "../app/context/TravelContext";
import type { LinkPrefill, PrefilledStay, PrefilledTicket } from "./link-prefill";
import type { LegSelection } from "./transport-legs";

/** The accommodation object exactly in the shape the accommodation step writes. */
function staySelection(stay: PrefilledStay, city: string, departureDate: string, returnDate: string, nights: number, travellers: number) {
  return {
    status: "selected" as const,
    id: `pkg-${stay.name}`,
    kind: "hotel" as const,
    name: stay.name,
    typeLabel: stay.typeLabel,
    cost: stay.priceTotalToman,
    pricePerNightToman: stay.pricePerNightToman,
    city,
    checkIn: departureDate,
    checkOut: returnDate,
    nights,
    adults: travellers,
    children: 0,
    infants: 0,
    childAges: [] as number[],
    infantAges: [] as number[],
    bookingUrl: stay.bookingUrl,
    imageUrl: stay.photo,
    provider: stay.provider,
    providerLabel: stay.providerLabel,
    fromPackage: true,
  };
}

/**
 * One leg from one real fare.
 *
 * The price is the *unit* fare times the party size — the same multiplication
 * the transport page does — so the day plan, the budget bar and the ticket card
 * all price the identical number.
 */
function legFromTicket(ticket: PrefilledTicket, travellers: number, date: string, fetchedAt: string): LegSelection {
  return {
    vehicleId: ticket.mode,
    cost: Math.round(ticket.priceToman * travellers),
    unitPrice: ticket.priceToman,
    offerId: `pkg:${ticket.bookingUrl}`,
    offerTitle: `${ticket.operator}${ticket.service ? ` · ${ticket.service}` : ""}`.trim(),
    provider: ticket.provider,
    providerLabel: ticket.providerLabel,
    bookingUrl: ticket.bookingUrl,
    fetchedAt,
    details: { fromPackage: true, departure: ticket.departure, arrival: ticket.arrival },
    date,
  };
}

export type PackageApplyOptions = {
  /** The clock written onto the selection; injected so this stays testable. */
  nowIso?: string;
};

/**
 * The fields a package link writes into the trip.
 *
 * Only a link that really carries a package (a ticket or a package id) is
 * applied; a bare route link is left to the start flow, exactly as before.
 * Returns `null` when there is nothing of the package to apply.
 */
export function packageTravel(prefill: LinkPrefill, current: TravelData, options: PackageApplyOptions = {}): Partial<TravelData> | null {
  if (!prefill.ticket && !prefill.packageId) return null;
  const nowIso = options.nowIso || new Date().toISOString();

  const travellers = prefill.travellers || current.travelers || 1;
  const departureDate = prefill.departureDate || current.departureDate;
  const returnDate = prefill.returnDate || current.returnDate;
  const days = prefill.days || current.days;
  const nights = nightsOf(departureDate, returnDate) ?? Math.max(1, (days || 1) - 1);

  const outbound = prefill.ticket ? legFromTicket(prefill.ticket, travellers, departureDate, nowIso) : null;
  const returning = prefill.returnTicket ? legFromTicket(prefill.returnTicket, travellers, returnDate, nowIso) : null;

  /**
   * The trip's transport is the book — the same shape the transport page writes.
   * A package with only an outbound fare carries only the outbound leg: the
   * return is *not* fabricated from it, and the day plan will show it as «انتخاب
   * نشده» until the traveller picks one.
   */
  const transport =
    outbound || returning
      ? {
          ...(outbound || returning || {}),
          outbound,
          return: returning,
          origin: prefill.origin || current.origin,
          destination: prefill.destination || current.destination,
          departureDate,
          returnDate,
          travelers: travellers,
          days,
        }
      : null;

  const stay = prefill.stay;
  const destination = prefill.destination || current.destination;

  return {
    origin: prefill.origin || current.origin,
    destination,
    departureDate,
    returnDate,
    days,
    travelers: travellers,
    children: 0,
    infants: 0,
    tripStyle: "",
    quizResult: "",
    quizAnswers: {},
    quizStep: 0,
    accommodation: stay ? staySelection(stay, destination, departureDate, returnDate, nights, travellers) : null,
    transport,
  };
}

/** Whole nights between two ISO dates, or `null` when the pair is not a journey. */
function nightsOf(departureDate: string, returnDate: string): number | null {
  if (!departureDate || !returnDate) return null;
  const from = Date.parse(`${departureDate}T00:00:00Z`);
  const to = Date.parse(`${returnDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return Math.round((to - from) / 86_400_000);
}
