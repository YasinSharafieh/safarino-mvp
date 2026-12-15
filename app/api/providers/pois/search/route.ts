import { NextRequest, NextResponse } from "next/server";
import { searchCityPois } from "../../../../../lib/poi-search";
import { readWithRefresh, snapshotKey, writeSnapshot } from "../../../../../lib/snapshot-store";
import { attachPlaceDetails } from "../../../../../lib/place-photos";

/** Attractions of a city barely change, so a saved copy is good for a day. */
const FRESH_SECONDS = 86_400;
const KEEP_SECONDS = 604_800;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let city = "";
  try {
    const body = (await request.json()) as { city?: unknown; limit?: unknown };
    city = typeof body.city === "string" ? body.city.trim().slice(0, 80) : "";
    const limit = typeof body.limit === "number" && Number.isFinite(body.limit) ? Math.min(60, Math.max(6, Math.round(body.limit))) : 40;
    if (!city) return NextResponse.json({ success: false, error: "نام مقصد را وارد کنید." }, { status: 400 });
    const started = Date.now();
    const base = snapshotKey("pois", { city, limit });
    /**
     * «پاسخی که هیچ جاذبه‌ای ندارد، پاسخ نیست.»
     *
     * A crawl that found nothing used to be stored as the day's answer — so one
     * bad minute (Overpass answering 502, Wikidata throttling us) left the city
     * empty for twelve hours, and the traveller saw «جاذبه‌ای پیدا نشد» on every
     * visit after. An empty answer is now worth two minutes, never a day, and it
     * is never allowed to replace a good copy.
     */
    /**
     * «پاسخ نصفه‌ونیمه را یک روز کامل نگه ندار.»
     *
     * Measured on the deployed site: رشت came back with ten places from a single
     * source — the other two had been throttled — and that thin answer was then
     * served for a whole day, so a correct retry a minute later could never
     * replace it. An answer is «worth a day» only when it is a real list: enough
     * places that the city is not a stub, and at least two of the three sources
     * answering. Anything less is kept for two minutes and asked again.
     */
    const worthKeeping = (value: Record<string, unknown>) => {
      const pois = (value as { pois?: unknown[] }).pois;
      if (!Array.isArray(pois) || pois.length === 0) return false;
      if (pois.length >= 24) return true;
      const sources = (value as { sources?: Record<string, string> }).sources;
      const answered = Object.values(sources ?? {}).filter((state) => state === "ok").length;
      return pois.length >= 8 && answered >= 2;
    };
    const saved = await readWithRefresh<Record<string, unknown>>(base, async () => (await searchCityPois(city, limit)) as unknown as Record<string, unknown>, {
      ttlSeconds: FRESH_SECONDS,
      keepSeconds: KEEP_SECONDS,
      worthKeeping,
    });
    if (saved.snapshot) {
      if (saved.source === "stale-cache" && saved.refreshed) void saved.refreshed();
      // Pictures are added on the way out, so an older saved copy also gets them.
      const value = { ...saved.snapshot.value } as { pois?: Record<string, unknown>[] };
      if (Array.isArray(value.pois)) value.pois = (await attachPlaceDetails(value.pois as unknown as Parameters<typeof attachPlaceDetails>[0], { maxPhotos: limit })) as unknown as Record<string, unknown>[];
      return NextResponse.json(
        { success: true, cached: true, fromStore: saved.source === "stale-cache" ? "last-saved" : "just-fetched", savedAt: saved.snapshot.storedAt, ...value },
        { headers: { "X-Safarino-Source": saved.source, "X-Safarino-Ms": String(Date.now() - started) } },
      );
    }
    const result = await searchCityPois(city, limit);
    /**
     * A live crawl that came back with nothing is retried once. The three open
     * sources are independent and all three flake; a single retry a moment later
     * turns most empty answers into a real list, and the traveller is already
     * waiting for this one request.
     */
    let finalResult = result;
    if (!result.pois.length) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      const retry = await searchCityPois(city, limit);
      if (retry.pois.length) finalResult = retry;
    }
    // A thin answer may still be displayed, but must not replace the last good snapshot.
    if (worthKeeping(finalResult as unknown as Record<string, unknown>)) {
      await writeSnapshot(base, finalResult as unknown as Record<string, unknown>, FRESH_SECONDS, KEEP_SECONDS);
    }
    // Pictures are cached separately for a week, so they are not stored in the daily snapshot.
    const withPhotos = { ...finalResult, pois: await attachPlaceDetails([...finalResult.pois], { maxPhotos: limit }) };
    return NextResponse.json({ success: true, cached: false, fromStore: "crawled-now", ...withPhotos }, {
      headers: { "X-Safarino-Source": "live", "X-Safarino-Ms": String(Date.now() - started) },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: true,
        city,
        latitude: null,
        longitude: null,
        pois: [],
        poisWithArticle: 0,
        sources: { openstreetmap: "failed", wikidata: "failed", wikipedia: "failed" },
        note: error instanceof Error ? `خواندن جاذبه‌های واقعی انجام نشد: ${error.message}` : "خواندن جاذبه‌های واقعی انجام نشد.",
      },
      { status: 200 },
    );
  }
}
