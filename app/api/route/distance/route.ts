import { NextRequest, NextResponse } from "next/server";
import { resolveIranianCity } from "../../../../lib/iran-cities";
import { neshanConfigured, neshanPairDistances } from "../../../../lib/neshan";
import { getProviderCache, setProviderCache } from "../../../../lib/provider-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Road = { distanceKm: number; durationMinutes: number; provider: "osrm" | "neshan" };

/**
 * The road distance between two cities, with a fallback.
 *
 * OSRM's public router (`router.project-osrm.org`) is a demonstration endpoint:
 * it is free precisely because it is best-effort, and it rate-limits or drops
 * requests without warning. It was the only source, so when it refused, the car
 * calculator silently lost the intercity distance and fell back to city-only
 * driving — a traveller planning Tehran→Isfahan was shown 105 km of the 981.
 *
 * Neshan is the keyed, licensed provider the project already pays for, so it is
 * the fallback. Whichever answers is cached for a day and named in `provider`,
 * so the number can still be traced to its source.
 */
async function fromOsrm(origin: { latitude: number; longitude: number }, destination: { latitude: number; longitude: number }): Promise<Road | null> {
  try {
    const coordinates = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=false&steps=false`,
      { headers: { Accept: "application/json", "User-Agent": "Safarino/1.0" }, cache: "no-store", signal: AbortSignal.timeout(12_000) },
    );
    if (!response.ok) return null;
    const payload = await response.json();
    const route = payload?.routes?.[0];
    if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) return null;
    return {
      distanceKm: Math.round(route.distance / 100) / 10,
      durationMinutes: Math.round(route.duration / 60),
      provider: "osrm",
    };
  } catch {
    return null;
  }
}

async function fromNeshan(origin: { latitude: number; longitude: number }, destination: { latitude: number; longitude: number }): Promise<Road | null> {
  if (!neshanConfigured()) return null;
  try {
    const result = await neshanPairDistances([{ from: origin, to: destination }], { timeoutMs: 12_000 });
    if (result.status !== "ok") return null;
    const leg = result.items[0];
    if (!leg || !(leg.distanceKm > 0)) return null;
    return { distanceKm: leg.distanceKm, durationMinutes: leg.durationMinutes, provider: "neshan" };
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const origin = resolveIranianCity(String(body.origin || ""));
    const destination = resolveIranianCity(String(body.destination || ""));
    if (!origin || !destination || origin.code === destination.code) {
      return NextResponse.json({ success: false, error: "مبدأ یا مقصد برای مسیریابی معتبر نیست." }, { status: 400 });
    }
    if (origin.latitude === undefined || origin.longitude === undefined || destination.latitude === undefined || destination.longitude === undefined) {
      return NextResponse.json({ success: false, error: "مسیریابی جاده‌ای برای این شهر هنوز در دسترس نیست." }, { status: 404 });
    }

    const cacheKey = `safarino:road-route:${origin.code}:${destination.code}`;
    const cached = await getProviderCache<Record<string, unknown>>(cacheKey);
    if (cached) return NextResponse.json({ success: true, cached: true, ...cached });

    // The guard above proved both coordinates exist; naming them keeps the
    // helpers' signatures honest instead of widening them to optional.
    const from = { latitude: Number(origin.latitude), longitude: Number(origin.longitude) };
    const to = { latitude: Number(destination.latitude), longitude: Number(destination.longitude) };
    const road = (await fromOsrm(from, to)) || (await fromNeshan(from, to));
    if (!road) {
      return NextResponse.json({ success: false, error: "دریافت مسیر جاده‌ای انجام نشد." }, { status: 502 });
    }

    const result = {
      provider: road.provider,
      origin: origin.name,
      destination: destination.name,
      distanceKm: road.distanceKm,
      durationMinutes: road.durationMinutes,
      fetchedAt: new Date().toISOString(),
    };
    await setProviderCache(cacheKey, result, 86_400);
    return NextResponse.json({ success: true, cached: false, ...result });
  } catch {
    return NextResponse.json({ success: false, error: "دریافت مسیر جاده‌ای انجام نشد." }, { status: 502 });
  }
}
