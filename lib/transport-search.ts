/**
 * One place that talks to the ticket providers.
 *
 * The transport page and the home-page trip packages both need the same live
 * answer for the same route and date, so the search lives here: one crawl, one
 * saved snapshot, and both screens show exactly the same numbers and links.
 */

import { readWithRefresh, snapshotKey, writeSnapshot } from "./snapshot-store";
import { cleanFacts } from "./service-facts";
import { searchAlibabaFlights } from "./alibaba-flights";
import { searchAlibabaTrains, searchAlibabaBuses } from "./alibaba-ground";
import { searchSafar724Buses } from "./safar724-bus";
import { resolveIranianCity, transportCityCode } from "./iran-cities";
import {
  dedupeTransportOffers,
  PROVIDER_LABELS,
  type ProviderStatus,
  type TransportMode,
  type TransportOffer,
  type TransportProviderId,
} from "./transport-types";

/** Ticket lists change faster than hotels, so the saved copy lives for 20 minutes. */
export const TRANSPORT_FRESH_SECONDS = 1_200;
export const TRANSPORT_KEEP_SECONDS = 43_200;

export type TransportSearchInput = {
  mode: TransportMode;
  origin: string;
  destination: string;
  date: string;
  returnDate?: string;
  adults: number;
  children: number;
  infants: number;
};

export type TransportSearchPayload = {
  success: boolean;
  mode: TransportMode;
  origin: string;
  destination: string;
  date: string;
  returnDate?: string;
  offers: TransportOffer[];
  returningOffers: TransportOffer[];
  duplicateCount: number;
  providerStatuses: ProviderStatus[];
  fetchedAt: string;
};

/** The live answer, served from the shared snapshot store when one exists. */
/**
 * The days around today that the providers actually have open for this route.
 *
 * Ticket windows open in waves — on the live site the same route had fifty
 * flights two days out, one flight forty-five days out and nothing today — so
 * the answer is measured, never assumed. One real search per day, run in small
 * parallel batches; anything that fails is simply left out of the answer.
 */
export async function ticketAvailability(
  input: Omit<TransportSearchInput, "date">,
  days = 30,
  startDate?: string,
): Promise<{ dates: { date: string; cheapestToman: number | null; offers: number }[]; checked: number }> {
  const today = new Date(Date.now() + 3.5 * 3_600_000).toISOString().slice(0, 10);
  const firstDate = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate >= today ? startDate : today;
  const dates: string[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(`${firstDate}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    dates.push(day.toISOString().slice(0, 10));
  }
  const rows: { date: string; cheapestToman: number | null; offers: number }[] = [];
  for (let start = 0; start < dates.length; start += 8) {
    const batch = dates.slice(start, start + 8);
    const answers = await Promise.all(
      batch.map(async (date) => {
        try {
          const { payload } = await searchTransport({ ...input, date });
          const cheapest = payload.offers.reduce<number | null>(
            (best, offer) => (best === null || offer.priceToman < best ? offer.priceToman : best),
            null,
          );
          return { date, cheapestToman: cheapest, offers: payload.offers.length };
        } catch {
          return null;
        }
      }),
    );
    for (const answer of answers) if (answer) rows.push(answer);
  }
  return { dates: rows, checked: rows.length };
}

export async function searchTransport(input: TransportSearchInput): Promise<{ payload: TransportSearchPayload; source: string; savedAt?: string }> {
  /**
   * v5 throws away every copy — including the failures that v4 was allowed to
   * store for twelve hours: those entries are what made a route look dead long
   * after the provider had recovered.
   *
   * v4 threw away every copy saved before the ticket lists learned to carry the
   * operator's own facts. A snapshot is a payload, not a query: without this the
   * twelve-hour copy of an old-shape answer would keep the enrichment invisible
   * for hours after the deploy, on exactly the routes people look at most.
   */
  const base = snapshotKey("transport-v5", {
    mode: input.mode,
    origin: input.origin,
    destination: input.destination,
    date: input.date,
    returnDate: input.returnDate || "",
    adults: input.adults,
    children: input.children,
    infants: input.infants,
  });
  /* An empty or failed answer is never kept the way a good one is. */
  const worthKeeping = (payload: TransportSearchPayload) =>
    payload.offers.length > 0 && payload.providerStatuses.every((status) => status.status === "ok");
  const saved = await readWithRefresh<TransportSearchPayload>(base, async () => crawlTransport(input), {
    ttlSeconds: TRANSPORT_FRESH_SECONDS,
    keepSeconds: TRANSPORT_KEEP_SECONDS,
    worthKeeping,
  });
  if (saved.snapshot) {
    if (saved.source === "stale-cache" && saved.refreshed) void saved.refreshed();
    return { payload: saved.snapshot.value, source: saved.source, savedAt: saved.snapshot.storedAt };
  }
  const live = await crawlTransport(input);
  /*
   * An empty or failed answer is never kept the way a good one is.
   *
   * The keep window is twelve hours so a route that answered once still shows
   * instantly later; but a route that found nothing (or whose provider did not
   * answer) used to be stored for those same twelve hours — so one bad minute
   * blanked the ticket list for half a day, even after the provider recovered.
   * A poor answer is kept for ten minutes only, and asked again after that.
   */
  const isGood = worthKeeping(live);
  if (isGood) await writeSnapshot(base, live, TRANSPORT_FRESH_SECONDS, TRANSPORT_KEEP_SECONDS);
  return { payload: live, source: "live" };
}

function fromAlibabaFlights(rows: unknown): TransportOffer[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((value): TransportOffer[] => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const price = Number(row.priceToman);
    const departure = String(row.departure || "");
    if (!Number.isFinite(price) || price <= 0 || !departure) return [];
    const airline = String(row.airline || "پرواز");
    const flightNumber = String(row.flightNumber || "");
    return [{
      id: String(row.id || `${airline}-${flightNumber}-${departure}`),
      provider: "alibaba",
      mode: "plane",
      operator: airline,
      logoUrl: row.logoUrl ? String(row.logoUrl) : null,
      serviceLabel: flightNumber,
      departure,
      arrival: row.arrival ? String(row.arrival) : null,
      priceToman: Math.round(price),
      childPriceToman: Number.isFinite(Number(row.childPriceToman)) ? Number(row.childPriceToman) : null,
      infantPriceToman: Number.isFinite(Number(row.infantPriceToman)) ? Number(row.infantPriceToman) : null,
      seatsLeft: Number.isFinite(Number(row.seatsLeft)) ? Number(row.seatsLeft) : null,
      companyName: airline,
      amenities: Array.isArray(row.amenities) ? row.amenities.map(String) : [],
      ...(row.destinationTerminal ? { destinationStation: String(row.destinationTerminal) } : {}),
      ...(row.terminal !== null && row.terminal !== undefined && String(row.terminal).trim() ? { originStation: `ترمینال ${String(row.terminal)}` } : {}),
      details: cleanFacts([
        ...(Array.isArray(row.amenities) ? row.amenities.map(String) : []),
        row.fareClass ? String(row.fareClass) : "",
        row.aircraft ? String(row.aircraft) : "",
        row.baggageKg ? `${String(row.baggageKg)} کیلوگرم بار` : "",
      ], { drop: [String(row.fareClass || ""), String(row.aircraft || ""), row.baggageKg ? `${String(row.baggageKg)} کیلوگرم بار` : ""] }),
      bookingUrl: "",
      bookingNote: "",
    }];
  });
}

function fromAlibabaGround(rows: unknown, mode: "train" | "bus", bookingUrl: string): TransportOffer[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((value): TransportOffer[] => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const price = Number(row.priceToman);
    const departure = String(row.departure || "");
    if (!Number.isFinite(price) || price <= 0 || !departure) return [];
    return [{
      id: String(row.id || `${mode}-${departure}`),
      provider: "alibaba",
      mode,
      operator: String(row.title || (mode === "train" ? "قطار" : "اتوبوس")),
      logoUrl: row.logoUrl ? String(row.logoUrl) : null,
      serviceLabel: String(row.subtitle || ""),
      departure,
      arrival: row.arrival ? String(row.arrival) : null,
      priceToman: Math.round(price),
      childPriceToman: null,
      infantPriceToman: null,
      seatsLeft: Number.isFinite(Number(row.seatsLeft)) ? Number(row.seatsLeft) : null,
      companyName: String(row.companyName || row.title || ""),
      amenities: Array.isArray(row.amenities) ? row.amenities.map(String) : [],
      ...(row.originStation ? { originStation: String(row.originStation) } : {}),
      ...(row.destinationStation ? { destinationStation: String(row.destinationStation) } : {}),
      details: Array.isArray(row.details) ? row.details.map(String) : [],
      bookingUrl,
      bookingNote: "این بلیت در فهرست عمومی علی‌بابا است؛ با باز شدن صفحه، همان مسیر و تاریخ را ببین و شرکت و ساعت ردیف را تطبیق بده.",
    }];
  });
}

const STATUS_MESSAGES: Record<string, string> = {
  PROVIDER_RATE_LIMIT_EXCEEDED: "سهمیهٔ جستجوی این منبع پر شده است؛ کمی بعد دوباره تلاش کنید.",
  ALIBABA_HTTP_403: "علی‌بابا در حال حاضر به این سرور پاسخ نمی‌دهد.",
  // These two are not outages: the provider accepted the search but had not
  // finished answering within the time we wait. Saying «پاسخ نداد» made a
  // traveller think the site was down and give up on a date that was fine.
  ALIBABA_SEARCH_INCOMPLETE: "علی‌بابا فهرست این تاریخ را هنوز کامل نکرده؛ چند لحظه بعد دوباره بزن.",
  ALIBABA_MISSING_REQUEST_ID: "علی‌بابا این جست‌وجو را نپذیرفت؛ یک بار دیگر یا با تاریخ دیگری امتحان کن.",
  ALIBABA_BUS_CITY_NOT_FOUND: "این شهر در فهرست اتوبوس علی‌بابا نیست.",
  ALIBABA_REQUEST_FAILED: "ارتباط با علی‌بابا برقرار نشد؛ شبکه یا فیلتر را بررسی کن.",
};

function statusFor(provider: TransportProviderId, count: number, found: number, error?: unknown): ProviderStatus {
  const label = PROVIDER_LABELS[provider];
  if (!error) return { provider, label, status: count > 0 ? "ok" : "ok", count, found };
  const message = error instanceof Error ? error.message : String(error);
  return {
    provider,
    label,
    status: "failed",
    count,
    found,
    message: STATUS_MESSAGES[message] || "این منبع در این جستجو پاسخ نداد.",
  };
}

/** The actual provider crawl; kept separate so the snapshot store can call it. */
/**
 * City names are for people, codes are for providers.
 *
 * The ticket page sends codes, but a home-page deal and the companion send the
 * traveller's own words («تهران»), so the conversion happens here — once, for
 * every provider and every booking link — instead of being trusted to callers.
 */
function providerCodes(input: TransportSearchInput) {
  const code = (value: string) => {
    const city = resolveIranianCity(value);
    return city ? transportCityCode(city, input.mode) : value;
  };
  return { origin: code(input.origin), destination: code(input.destination) };
}

async function crawlTransport(input: TransportSearchInput): Promise<TransportSearchPayload> {
  const { mode, origin, destination, date, returnDate, adults, children, infants } = input;
  const provider = providerCodes(input);
  const providerInput: TransportSearchInput = { ...input, origin: provider.origin, destination: provider.destination };
  const statuses: ProviderStatus[] = [];
  const bundles: TransportOffer[][] = [];
  const returningBundles: TransportOffer[][] = [];

  const tasks: Promise<void>[] = [];

  const alibabaTask = (async () => {
    try {
      if (mode === "plane") {
        const result = await searchAlibabaFlights({ origin: providerInput.origin, destination: providerInput.destination, date, adults, children, infants, ...(returnDate ? { returnDate } : {}) });
        const legacy = result as unknown as Record<string, unknown>;
        const offers = fromAlibabaFlights(result.flights);
        const returning = fromAlibabaFlights(result.returning);
        const bookingUrl = infoUrl(legacy, "plane", providerInput);
        const withLinks = offers.map((offer) => ({ ...offer, bookingUrl, bookingNote: "صفحهٔ همین مسیر و تاریخ در علی‌بابا باز می‌شود؛ ردیف پرواز را تطبیق بده." }));
        const returningWithLinks = returning.map((offer) => ({ ...offer, bookingUrl: returnUrl(legacy, "plane", providerInput), bookingNote: "صفحهٔ همین مسیر و تاریخ بازگشت در علی‌بابا باز می‌شود." }));
        bundles.push(withLinks);
        returningBundles.push(returningWithLinks);
        statuses.push(statusFor("alibaba", withLinks.length, Number(result.count) || withLinks.length));
      } else if (mode === "train") {
        const result = await searchAlibabaTrains({ origin: providerInput.origin, destination: providerInput.destination, date, adults, children, infants, ...(returnDate ? { returnDate } : {}) });
        const offers = fromAlibabaGround(result.offers, "train", result.bookingUrl);
        const returning = fromAlibabaGround(result.returningOffers, "train", result.bookingUrl);
        bundles.push(offers);
        returningBundles.push(returning);
        statuses.push(statusFor("alibaba", offers.length, Number(result.count) || offers.length));
      } else {
        const result = await searchAlibabaBuses({ origin: providerInput.origin, destination: providerInput.destination, date, adults, children, infants, ...(returnDate ? { returnDate } : {}) });
        const offers = fromAlibabaGround(result.offers, "bus", result.bookingUrl);
        const returning = fromAlibabaGround(result.returningOffers, "bus", result.bookingUrl);
        bundles.push(offers);
        returningBundles.push(returning);
        statuses.push(statusFor("alibaba", offers.length, Number(result.count) || offers.length));
      }
    } catch (error) {
      statuses.push(statusFor("alibaba", 0, 0, error));
    }
  })();
  tasks.push(alibabaTask);

  if (mode === "bus") {
    tasks.push((async () => {
      const result = await searchSafar724Buses(origin, destination, date);
      bundles.push(result.offers);
      if (returnDate) {
        const back = await searchSafar724Buses(destination, origin, returnDate);
        returningBundles.push(back.offers);
      }
      statuses.push({
        provider: "safar724",
        label: PROVIDER_LABELS.safar724,
        status: result.status,
        count: result.offers.length,
        found: result.offers.length,
        message: result.message,
      });
    })());
  }

  await Promise.all(tasks);

  const merged = dedupeTransportOffers(bundles.flat().sort((a, b) => a.priceToman - b.priceToman));
  const mergedReturning = dedupeTransportOffers(returningBundles.flat().sort((a, b) => a.priceToman - b.priceToman));

  return {
    success: true,
    mode,
    origin,
    destination,
    date,
    ...(returnDate ? { returnDate } : {}),
    offers: merged.offers.map(readableOffer),
    returningOffers: mergedReturning.offers.map(readableOffer),
    duplicateCount: merged.removed,
    providerStatuses: statuses.sort((a, b) => a.provider.localeCompare(b.provider)),
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * One shape for everybody: every consumer (the ticket list, the plan, the
 * printed book) gets `title`, `subtitle` and `logoUrl` next to the internal
 * names, so no page can end up showing a bare «قطار» instead of the company.
 */
/** Provider text with Persian digits, so «4 ستاره» reads like «۴ ستاره». */
function faDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]).replace(/%/g, "٪");
}

function readableOffer(offer: TransportOffer): TransportOffer & { title: string; subtitle: string; logoUrl: string | null } {
  const subtitle = faDigits(offer.serviceLabel || "");
  const amenities = cleanFacts((offer.amenities || []).map(faDigits), { drop: [subtitle] });
  const station = (value: string | undefined, prefix: string) => (value ? `${prefix}: ${faDigits(value)}` : "");
  return {
    ...offer,
    operator: offer.operator || (offer.mode === "train" ? "قطار" : offer.mode === "bus" ? "اتوبوس" : "هواپیما"),
    title: faDigits(offer.operator || (offer.mode === "train" ? "قطار" : offer.mode === "bus" ? "اتوبوس" : "هواپیما")),
    subtitle,
    companyName: offer.companyName ? faDigits(offer.companyName) : undefined,
    ...(offer.originStation ? { originStation: faDigits(offer.originStation) } : {}),
    ...(offer.destinationStation ? { destinationStation: faDigits(offer.destinationStation) } : {}),
    amenities,
    /**
     * One readable line per ticket: where it leaves from, the provider's own
     * facilities, and nothing that merely repeats the headline or the subtitle.
     */
    details: cleanFacts(
      [
        station(offer.originStation, "ایستگاه مبدأ"),
        station(offer.destinationStation, "ایستگاه مقصد"),
        ...amenities,
        ...offer.details.map((detail) => faDigits(detail).trim()),
      ],
      { drop: [subtitle, faDigits(offer.operator || "")] },
    ),
    logoUrl: offer.logoUrl || null,
  };
}

function infoUrl(result: Record<string, unknown>, mode: TransportMode, input: TransportSearchInput): string {
  const direct = result.bookingUrl;
  if (typeof direct === "string" && direct.startsWith("https://")) return direct;
  return `https://www.alibaba.ir/${mode === "plane" ? "flights" : mode}/${input.origin}-${input.destination}`;
}

function returnUrl(result: Record<string, unknown>, mode: TransportMode, input: TransportSearchInput): string {
  const returning = result.returnBookingUrl;
  if (typeof returning === "string" && returning.startsWith("https://")) return returning;
  return infoUrl(result, mode, { ...input, origin: input.destination, destination: input.origin });
}


export { PROVIDER_LABELS };
