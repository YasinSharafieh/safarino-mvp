/**
 * Round 54 — «رفت و برگشت دو انتخاب جدا هستند، و تاریخ هر جا عوض شود همه‌جا عوض می‌شود».
 *
 * The traveller's report, in their own words:
 *
 *   «رفت رو انتخاب می‌کنم، بعد می‌رم برگشت رو انتخاب می‌کنم… رفت لغو می‌شه انگار.
 *    اصلاً بلیط‌های رفت و برگشت ربطی به هم نداره.»
 *   «۲۲ رو گرفتم رفت، ۲۴ رو گرفتم برگشت… با این که قبلاً ۱۷ تا ۲۴ زده بودم،
 *    باید همه‌چیز خودکار آپدیت شود — دو روز، و بر اساس اون برنامه‌ریزی بشه.»
 *
 * So two independent promises are locked here, and each is arithmetic, not opinion:
 *
 *   ۱. one leg never deletes the other; the last click *for that leg* wins;
 *      a return on a different date drops only the return;
 *   ۲. the length of the trip follows the two dates, and a room is re-dated and
 *      re-priced from its own nightly rate instead of vanishing.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMPTY_LEG_BOOK,
  legBookCost,
  legBookCount,
  nightsBetween,
  readLegBook,
  reconcileLegBook,
  withLeg,
  withoutLeg,
  type LegSelection,
} from "../lib/transport-legs";
import { chosenTransport, transportLegLines } from "../lib/transport-selection";

const train = (over: Partial<LegSelection> = {}): LegSelection => ({
  vehicleId: "train",
  cost: 1_800_000,
  offerTitle: "قطار رجا · ۵۰۰",
  provider: "alibaba",
  providerLabel: "علی‌بابا",
  bookingUrl: "https://www.alibaba.ir/train",
  details: { departure: "2026-12-13T07:30:00", arrival: "2026-12-13T15:00:00" },
  ...over,
});

/* ---------------------------------------------- ۱. the two legs are independent */

const outbound = withLeg(EMPTY_LEG_BOOK, "outbound", train({ date: "2026-12-13" }));
assert.equal(outbound.outbound?.offerTitle, "قطار رجا · ۵۰۰");

const both = withLeg(outbound, "return", train({ cost: 2_100_000, offerTitle: "قطار رجا · ۵۱۰", date: "2026-12-15" }));
assert.equal(both.outbound?.offerTitle, "قطار رجا · ۵۰۰", "انتخاب برگشت هرگز بلیت رفت را عوض یا لغو نمی‌کند");
assert.equal(both.return?.offerTitle, "قطار رجا · ۵۱۰");
assert.equal(legBookCost(both), 3_900_000, "جمع دو بلیت، همان چیزی است که سفر واقعاً می‌پردازد");
assert.equal(legBookCount(both), 2);

const returnOnly = withLeg(EMPTY_LEG_BOOK, "return", train({ cost: 2_100_000, date: "2026-12-15" }));
assert.equal(returnOnly.outbound, null, "برگشت بدون رفت هم یک انتخاب معتبر است، نه یک خطا");
assert.equal(returnOnly.return?.cost, 2_100_000);

// The last click for *that* leg wins — and touches nothing else.
const outboundTwice = withLeg(withLeg(outbound, "outbound", train({ cost: 900_000, offerTitle: "قطار سبز" })), "outbound", train({ cost: 700_000, offerTitle: "اتوبوس VIP", vehicleId: "bus" }));
assert.equal(outboundTwice.outbound?.offerTitle, "اتوبوس VIP", "آخرین انتخاب همان مسیر برنده است");
assert.equal(both.outbound?.offerTitle, "قطار رجا · ۵۰۰", "و کتاب قبلی دست‌نخورده می‌ماند");

// Clearing one leg leaves the other alone.
const clearedReturn = withoutLeg(both, "return");
assert.equal(clearedReturn.return, null);
assert.equal(clearedReturn.outbound?.offerTitle, "قطار رجا · ۵۰۰", "حذف برگشت، رفت را لغو نمی‌کند");

/* ------------------------------- ۲. a legacy single ticket is read as the outbound */

const legacy = readLegBook({ vehicleId: "train", cost: 3_512_000, offerTitle: "قطار ایران", details: { departure: "2026-12-13T08:00:00" } });
assert.equal(legacy.outbound?.cost, 3_512_000, "بلیت ذخیره‌شدهٔ قبل از این تغییر، از دست نمی‌رود");
assert.equal(legacy.return, null, "و برگشت تازه باز می‌ماند، نه این‌که از رفت ساخته شود");

const legacyChoice = chosenTransport({ vehicleId: "train", cost: 3_512_000, offerTitle: "قطار ایران" });
assert.equal(legacyChoice?.cost, 3_512_000);
assert.equal(legacyChoice?.legCount, 1);

/* ---------------------------------------- ۳. the chosen transport prices both legs */

const stored = { outbound: both.outbound, return: both.return };
const choice = chosenTransport(stored);
assert.ok(choice, "یک سفر رفت و برگشت، یک انتخاب واقعی است");
assert.equal(choice!.cost, 3_900_000, "مبلغ حمل‌ونقل = جمع رفت و برگشت، نه فقط یکی");
assert.equal(choice!.legCount, 2);
assert.equal(choice!.legs.outbound?.cost, 1_800_000);
assert.equal(choice!.legs.return?.cost, 2_100_000);
assert.equal(choice!.departure, "2026-12-13T07:30:00", "ساعت حرکت از بلیت رفت می‌آید");
assert.equal(choice!.arrival, "2026-12-13T15:00:00", "و رسیدن از آخرین مسیر انتخاب‌شده");
const lines = transportLegLines(choice!);
assert.equal(lines.length, 2);
assert.match(lines[0], /رفت/);
assert.match(lines[1], /برگشت/);

// A return with no outbound is still a real choice.
const returnOnlyChoice = chosenTransport({ outbound: null, return: returnOnly.return });
assert.ok(returnOnlyChoice, "برگشت تنها هم واقعاً انتخاب شده است");
assert.equal(returnOnlyChoice!.cost, 2_100_000);
assert.equal(returnOnlyChoice!.legs.outbound, null);
assert.equal(transportLegLines(returnOnlyChoice!).length, 1);

// Nothing that is not a real selection may be called one.
for (const broken of [null, {}, { outbound: null, return: null }, { outbound: { vehicleId: "train", cost: 0 } }, { vehicleId: "spaceship", cost: 100 }]) {
  assert.equal(chosenTransport(broken), null, `این مقدار نباید «انتخاب‌شده» خوانده شود: ${JSON.stringify(broken)}`);
}

/* ------------------------------------ ۴. dates: the length of the trip is derived */

assert.equal(nightsBetween("2026-12-13", "2026-12-15"), 2);
assert.equal(nightsBetween("2026-12-15", "2026-12-13"), null, "برگشت قبل از رفت، سفر نیست");
assert.equal(nightsBetween("2026-12-13", "2026-12-13"), null);

// ۱۷ → ۲۴ becomes ۲۲ → ۲۴: the trip is two nights now.
const moved = reconcileLegBook(both, { departureDate: "2026-12-24", returnDate: "2026-12-26" });
assert.equal(moved.days, 2, "طول سفر از خود دو تاریخ می‌آید");
assert.deepEqual(moved.dropped.sort(), ["outbound", "return"], "بلیت‌های تاریخ قبلی، بلیت این سفر نیستند");
assert.equal(moved.book.outbound, null);
assert.equal(moved.book.return, null);

// Moving only the departure drops only the outbound; the return stays as it was.
const halfMoved = reconcileLegBook(both, { departureDate: "2026-12-14", returnDate: "2026-12-15" });
assert.deepEqual(halfMoved.dropped, ["outbound"], "تاریخ رفت که عوض شد، فقط بلیت رفت باطل می‌شود");
assert.equal(halfMoved.book.return?.offerTitle, "قطار رجا · ۵۱۰", "برگشت دست‌نخورده می‌ماند");

// A leg with no recorded date is kept: there is no evidence against it.
const undated = readLegBook({
  outbound: train({ details: undefined }),
  return: train({ cost: 2_100_000, details: undefined }),
});
const keptUndated = reconcileLegBook(undated, { departureDate: "2026-12-24", returnDate: "2026-12-26" });
assert.deepEqual(keptUndated.dropped, [], "انتخاب بدون تاریخِ ثبت‌شده بی‌دلیل پاک نمی‌شود");
assert.ok(keptUndated.book.outbound && keptUndated.book.return);

// A payload written before dates were kept per leg still proves its own day from
// the clock the provider published — that is enough to tell the legs apart.
const legacyDated = readLegBook({
  outbound: train({ details: { departure: "2026-12-13T07:30:00" } }),
  return: train({ cost: 2_100_000, details: { departure: "2026-12-17T07:30:00" } }),
});
const legacyReconciled = reconcileLegBook(legacyDated, { departureDate: "2026-12-13", returnDate: "2026-12-15" });
assert.deepEqual(legacyReconciled.dropped, ["return"], "تاریخ بلیت برگشت از ساعت خودش خوانده می‌شود");
assert.ok(legacyReconciled.book.outbound, "و بلیت رفت همان روز سفر، سر جایش می‌ماند");

// A return that no longer exists (one-way trip) is not a return.
const oneWay = reconcileLegBook(both, { departureDate: "2026-12-13", returnDate: "" });
assert.deepEqual(oneWay.dropped, ["return"]);
assert.ok(oneWay.book.outbound, "یک‌طرفه شدن سفر، بلیت رفت را از بین نمی‌برد");

/* -------------------------------------- ۵. the pages and the model really use this */

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const ticketSearch = read("components/transport/TicketSearch.tsx");
assert.match(ticketSearch, /selectedIds/, "کارت بلیت باید انتخاب هر مسیر را جدا بداند");
assert.match(ticketSearch, /leg: thisLeg/, "هر انتخاب باید بگوید مال کدام مسیر است");
assert.match(ticketSearch, /هر دو مسیر انتخاب شده‌اند|برگشت جداست/, "کارت باید صریح بگوید رفت و برگشت جدا هستند");
assert.match(ticketSearch, /onLegDateMoved/, "تغییر تاریخ از داخل فهرست باید به صفحه خبر بدهد");

const transportPage = read("app/transport/page.tsx");
assert.match(transportPage, /readLegBook/, "صفحهٔ بلیت دو مسیر را جدا ذخیره می‌کند");
assert.match(transportPage, /clearLeg/, "و هر مسیر جداگانه حذف می‌شود");
assert.match(transportPage, /const transportTotal = \(outboundSelection\?\.cost \|\| 0\) \+ \(returnLeg\?\.cost \|\| 0\)/, "بودجه باید جمع دو بلیت را حساب کند");
assert.match(transportPage, /applyDates/, "تغییر تاریخ یک مسیرِ واحدِ اثرگذاری دارد");
assert.match(transportPage, /days: daysFromDates/, "و طول سفر را از دو تاریخ می‌نویسد");

const context = read("app/context/TravelContext.tsx");
assert.doesNotMatch(context, /window\.localStorage\.removeItem\("safarino-accommodation-selection-v1"\)/, "اتاق انتخاب‌شده با تغییر تاریخ حذف نمی‌شود");
assert.match(context, /checkIn: nextCheckIn/, "بلکه تاریخش با سفر هم‌قدم می‌شود");

const accommodation = read("app/accommodation/page.tsx");
assert.match(accommodation, /re-priced from the room's own nightly rate/, "اتاق بر اساس نرخ شب خودش دوباره قیمت می‌خورد");

const plan = read("app/plan/page.tsx");
assert.match(plan, /picked\.legs\.return/, "برنامهٔ سفر بلیت برگشت را هم نشان می‌دهد");
const itinerary = read("app/itinerary/page.tsx");
assert.match(itinerary, /chosen\.legs\.return/, "دفترچهٔ سفر بلیت برگشت را هم نشان می‌دهد");

console.log("✅ round 54: رفت و برگشت دو انتخاب جدا هستند، و تاریخ‌ها همه‌جا با هم حرکت می‌کنند");
