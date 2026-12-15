/**
 * «همیشه زنده» — the reliability rules, pinned.
 *
 * A traveller must never read «سرور پاسخگو نبود» because one packet was lost on
 * the way to a provider. These checks fail the gate if the retry layer, its
 * budgets, or the honest wording ever regress.
 *
 *   npx tsx scripts/test-live-reliability.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_RETRY, backoffDelay, isTransientError, isTransientStatus, withRetry } from "../lib/reliable-fetch";

const root = join(import.meta.dirname ?? ".", "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

async function main() {
  /* ── 1. the policy itself ─────────────────────────────────────────────── */
  check("three attempts by default", DEFAULT_RETRY.attempts >= 3, String(DEFAULT_RETRY.attempts));
  check("there is a ceiling for the whole call", DEFAULT_RETRY.totalMs >= 10_000 && DEFAULT_RETRY.totalMs <= 40_000, String(DEFAULT_RETRY.totalMs));

  /* ── 2. which faults are worth asking again ───────────────────────────── */
  check("5xx is transient", isTransientStatus(503) && isTransientStatus(500) && isTransientStatus(524));
  check("429 is transient", isTransientStatus(429));
  check("404 and 403 are final", !isTransientStatus(404) && !isTransientStatus(403) && !isTransientStatus(400));
  check("timeout is transient", isTransientError(Object.assign(new Error("x"), { name: "TimeoutError" })));
  check("socket reset is transient", isTransientError(new Error("fetch failed")));

  /* ── 3. the waits grow, and never collapse to zero ────────────────────── */
  const d0 = backoffDelay(0, 200);
  const d1 = backoffDelay(1, 200);
  check("the second wait is longer than the first", d1 > d0, `${d0} → ${d1}`);
  check("no attempt waits zero", Math.min(d0, d1) >= 50);

  /* ── 4. behaviour: one failure is invisible, a permanent one is final ─── */
  let calls = 0;
  const recovered = await withRetry(async () => {
    calls += 1;
    if (calls < 3) throw Object.assign(new Error("fetch failed"), { status: 503 });
    return "یک بلیت";
  }, { policy: { baseDelayMs: 10 } });
  check("two failed attempts then success returns the data", recovered === "یک بلیت" && calls === 3, `calls=${calls}`);

  let permanentCalls = 0;
  let threw = false;
  try {
    await withRetry(async () => {
      permanentCalls += 1;
      throw Object.assign(new Error("not found"), { status: 404 });
    }, { policy: { baseDelayMs: 10 } });
  } catch {
    threw = true;
  }
  check("a 404 is asked exactly once", threw && permanentCalls === 1, `calls=${permanentCalls}`);

  let attempts = 0;
  try {
    await withRetry(async () => {
      attempts += 1;
      throw Object.assign(new Error("down"), { status: 503 });
    }, { policy: { attempts: 3, baseDelayMs: 10 } });
  } catch { /* expected */ }
  check("a provider that stays down gives up after the policy", attempts === 3, `calls=${attempts}`);

  /* ── 5. every live source goes through the layer ──────────────────────── */
  const publicHttp = read("lib/public-provider-http.ts");
  check("stay providers are asked through withRetry", publicHttp.includes("withRetry("));
  const alibaba = read("lib/alibaba-flights.ts");
  check("alibaba goes through withRetry", alibaba.includes("withRetry("));
  check("every alibaba call now goes through the shared retry", alibaba.includes("onceAlibaba") && alibaba.includes("withRetry("));

  const transport = read("lib/transport-search.ts");

  /* ── 6. the screens retry once, and never blame the server ────────────── */
  const tickets = read("components/transport/TicketSearch.tsx");
  check("ticket page retries by itself once", tickets.includes("attempt < 2"));
  const stays = read("app/accommodation/page.tsx");
  check("stay page retries by itself once", stays.includes("stayRetried"));

  const screens = [tickets, stays];
  /* Comments may quote the old sentence; what is *rendered* must not. */
  const rendered = [tickets, stays].map((text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""));
  const blame = rendered.filter((text) => /سرور پاسخگو نبود/.test(text));
  check("no screen renders «سرور پاسخگو نبود»", blame.length === 0);

  /* ── 7. the honest wording that replaced it ───────────────────────────── */
  check("ticket page distinguishes a failed leg without assuming the route is valid", /جست‌وجوی بلیت رفت کامل نشد/.test(tickets) && /جست‌وجوی بلیت برگشت کامل نشد/.test(tickets));
  check("stay page tells the traveller the date is fine", /تاریخ و شهر درست است/.test(stays));

  /* ── 8. a stale copy is never dressed up as a live read ───────────────── */
  check("the stay page keeps its «saved copy» flag", stays.includes("fromSavedCopy"));
  check("the ticket route reports where an answer came from", read("app/api/providers/transport/search/route.ts").includes("fromStore"));


  /* ── 9. a failed crawl is never stored as a twelve-hour answer ────────── */
  const store = read("lib/snapshot-store.ts");
  check("the store can tell a good answer from a bad one", store.includes("worthKeeping"));
  check("a bad refresh never overwrites a good snapshot", store.includes("if (good) await writeSnapshot"));
  check("a remembered failure is never served as an answer", store.includes("worthKeeping(staleRaw.value)") || store.includes("!options.worthKeeping(staleRaw.value)"));
  check("the ticket snapshot key changed so poisoned copies are gone", transport.includes('snapshotKey("transport-v5"'));
  check("the ticket search passes its own rule to the store", transport.includes("worthKeeping,"));
  check("alibaba gets a budget longer than its own poll loop", /totalMs: 45_000/.test(alibaba));

  if (failed) {
    console.log(`\n❌ ${failed} بررسی شکست خورد`);
    process.exit(1);
  }
  console.log("\n✅ همهٔ منابع زنده با تلاش مجدد هوشمند خوانده می‌شوند و هیچ صفحه‌ای سرور را مقصر اعلام نمی‌کند");
}

void main();
