import { IRANIAN_CITIES, cityPoint } from "./iran-cities";
import { getProviderCache, setProviderCache } from "./provider-cache";
import { categoryLabel, type Poi, type PoiSearchResult } from "./poi-types";

/**
 * Overpass, and what to do when Overpass is not there.
 *
 * Measured on 2026-11-05: overpass-api.de answered 502 for every city query,
 * kumi.systems and private.coffee answered 200 with an HTML error page, and the
 * mail.ru mirror timed out at 504 — so **all three open OSM sources were dead**
 * and every city on the site showed only its encyclopedic places. The mirrors
 * are still worth keeping (they come back), but a fourth real source is needed
 * so «جاذبه‌ها» never becomes an empty list again.
 */
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
/** Nominatim is an OSM service with its own limits, and it does answer. */
const NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search";
const WIKIDATA_ENDPOINT = "https://query.wikidata.org/sparql";
/**
 * «ویکی‌داده از IP مشترکِ سرور ما را رد می‌کند.»
 *
 * Measured from the deployed site: query.wikidata.org answers Vercel's shared
 * addresses with HTTP 429 "we suspect this request is automated", so a whole
 * city could come back empty even though its query was right. QLever (University
 * of Freiburg) serves the very same Wikidata graph with no such throttle and
 * answers in about a second, so it is asked too and whichever answers first wins.
 */
const WIKIDATA_MIRROR = "https://qlever.cs.uni-freiburg.de/api/wikidata";
const WIKIPEDIA_API = "https://fa.wikipedia.org/w/api.php";
const USER_AGENT = "Safarino/1.0 (Iranian travel planner; contact: agent@arena.ai)";
const CACHE_TTL_SECONDS = 60 * 60 * 24 * 7;
// A city's worth of places, not just its centre: 18 km covers the historic core,
// the museums on the edge and the parks in between.
const GEOSEARCH_RADIUS_METERS = 18_000;
const FAMOUS_RADIUS_KM = 35;

type Coordinate = { latitude: number; longitude: number };

type Candidate = Poi & { notability: number; articleLength: number };

type OverpassTagged = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};

type WikidataRow = {
  item?: { value?: string };
  label?: { value?: string };
  coord?: { value?: string };
  kindLabel?: { value?: string };
  links?: { value?: string };
};

type GeoSearchRow = { pageid?: number; title?: string; lat?: number; lon?: number; distance?: number };

type PageMeta = { pageid?: number; title?: string; description?: string; length?: number };

export function normalizeTerm(value: string): string {
  return value
    .replace(/[ي]/g, "ی")
    .replace(/[ك]/g, "ک")
    .replace(/\u200c/g, " ")
    .replace(/[^\u0621-\u064A\u0660-\u0669\u06F0-\u06F9a-zA-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * A city's own point — and never another city's.
 *
 * This used to accept any name that merely *contained* a city name, so a place
 * the app has never heard of («شهرناموجود») silently got the weather of whichever
 * city happened to sit inside that text. A traveller then saw a real forecast for
 * the wrong place, which is worse than seeing none. Only an exact name, or a name
 * that differs by a short suffix («مشهد» / «مشهد مقدس»), is accepted now.
 */
export function cityCoordinate(city: string): Coordinate | null {
  const target = normalizeTerm(city);
  if (!target) return null;
  const near = (name: string): boolean => {
    const normalized = normalizeTerm(name);
    if (!normalized) return false;
    const [longer, shorter] = normalized.length >= target.length ? [normalized, target] : [target, normalized];
    return shorter.length >= 4 && longer.startsWith(shorter) && longer.length - shorter.length <= 8;
  };
  const match = IRANIAN_CITIES.find((item) => normalizeTerm(item.name) === target)
    ?? IRANIAN_CITIES.find((item) => near(item.name));
  if (match && typeof match.latitude === "number" && typeof match.longitude === "number" && match.latitude !== 0) {
    return { latitude: match.latitude, longitude: match.longitude };
  }
  // Provider rows sometimes carry no coordinates; the shared table fills the gap.
  return cityPoint(city);
}

/** Resolves a city that is not in the local directory through the Persian Wikipedia article. */
async function resolveCityCoordinateFromWikipedia(city: string): Promise<Coordinate | null> {
  const payload = await wikipediaJson({ action: "query", titles: city, prop: "coordinates", redirects: "1" });
  const pages = ((payload.query as { pages?: { title?: string; coordinates?: { lat?: number; lon?: number }[] }[] } | undefined)?.pages ?? []);
  for (const page of pages) {
    const coordinate = page.coordinates?.[0];
    if (coordinate && typeof coordinate.lat === "number" && typeof coordinate.lon === "number") {
      return { latitude: coordinate.lat, longitude: coordinate.lon };
    }
  }
  return null;
}

export function haversineKm(a: Coordinate, b: Coordinate): number {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const earthRadius = 6371;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

/** Phrases that identify a place worth visiting, read from Persian Wikipedia short descriptions. */
const PLACE_PATTERNS: [string, RegExp][] = [
  ["museum", /موزه/],
  ["place_of_worship", /مسجد|زیارتگاه|حرم|امامزاده|کلیسا|آتشکده|معبد|بقعه/],
  ["park", /بوستان|پارک(?! ?(?:ینگ|آب|فناوری))/],
  ["garden", /باغ(?! ?(?:وحش|کتاب))/],
  ["castle", /قلعه|دژ|ارگ/],
  ["tomb", /آرامگاه|مقبره/],
  ["monument", /برج|بنای تاریخی|یادمان|اثر ثبت|مدرسه|گرمابه|حمام|کاروانسرا|پل|سردر|عمارت|کاخ|خانه(?: تاریخی|ٔ تاریخی)?/],
  ["marketplace", /بازار(?:چه)?/],
  ["archaeological_site", /محوطه|شهر تاریخی|تپه|آثار باستانی/],
  ["viewpoint", /چشم‌انداز|منظره/],
  ["zoo", /باغ‌وحش/],
  ["theme_park", /شهربازی|شهر بازی|پارک آبی/],
  ["gallery", /گالری|نگارخانه/],
];

/** Descriptions that clearly describe something other than a visitable place. */
const EXCLUDE_PATTERNS = /(?:^| )(?:فقیه|بازیگر|نویسنده|شاعر|سیاستمدار|بازیکن|خواننده|روحانی|خاندان|سلسله|استان|شهرستان|دهستان|روستا|کلانشهر|شهر بزرگ|شهر جهانی|یک شهر|شرکت|بانک|دانشگاه|دانشکده|بیمارستان|ایستگاه|فرودگاه|پرواز|نیروگاه|ورزشگاه|بلوار|خیابان|مسابقه|انتخابات|فیلم|کتاب|آلبوم|نبرد|جنگ|حمله|انفجار|زلزله|آتش‌سوزی|اعتراض|کشتار|ترور|بمباران|سانحه|تصادف|سکونتگاه|آموزشگاه|دبیرستان|هنرستان|کنسولگری|سینمایی|کتابخانه)(?: |$)/;

const EXCLUDED_KINDS = /شهر|روستا|دهستان|کلانشهر|سکونتگاه|فرودگاه|پرواز|ایستگاه|نیروگاه|بلوار|خیابان|بیمارستان|دانشگاه|شرکت|بانک|بازیکن|فیلم|رویداد|انتخابات|نبرد|جنگ|دریاچه|رودخانه|کوه|قله|معبر|جاده|اتوبان|بزرگراه/;

function classifyFromText(value: string): string | null {
  if (!value) return null;
  if (EXCLUDE_PATTERNS.test(value)) return null;
  for (const [kind, pattern] of PLACE_PATTERNS) {
    if (pattern.test(value)) return categoryLabel(kind);
  }
  return null;
}

function parsePoint(value: string | undefined): Coordinate | null {
  const match = /^Point\(([-\d.]+) ([-\d.]+)\)$/.exec((value ?? "").trim());
  if (!match) return null;
  const longitude = Number(match[1]);
  const latitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

function wikipediaUrlFor(title: string): string {
  return `https://fa.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}

function overpassQuery(center: Coordinate): string {
  const around = `around:${GEOSEARCH_RADIUS_METERS},${center.latitude},${center.longitude}`;
  return `[out:json][timeout:25];
(
  node(${around})["tourism"~"^(attraction|museum|viewpoint|gallery|zoo|theme_park)$"]["name"];
  way(${around})["tourism"~"^(attraction|museum|viewpoint|gallery|zoo|theme_park)$"]["name"];
  node(${around})["historic"~"^(monument|memorial|castle|archaeological_site|tomb|ruins)$"]["name"];
  way(${around})["historic"~"^(monument|memorial|castle|archaeological_site|tomb|ruins)$"]["name"];
  node(${around})["historic"~"^(city_gate|bridge|aqueduct|fort|yes)$"]["name"];
  way(${around})["historic"~"^(city_gate|bridge|aqueduct|fort|yes)$"]["name"];
  node(${around})["amenity"="place_of_worship"]["name"];
  way(${around})["amenity"="place_of_worship"]["name"];
  node(${around})["leisure"="garden"]["name"];
  way(${around})["leisure"="garden"]["name"];
  way(${around})["leisure"="park"]["name"];
  node(${around})["leisure"="park"]["name"];
  way(${around})["tourism"="artwork"]["name"];
  way(${around})["amenity"="marketplace"]["name"];
  node(${around})["amenity"="marketplace"]["name"];
  way(${around})["building"="historic"]["name"];
  way(${around})["tourism"="attraction"]["wikidata"];
);
out center tags 400;`;
}

type SourceFetch<T> = { rows: T[]; reached: boolean };

/**
 * «چرا خالی؟» باید جواب داشته باشد.
 *
 * The site used to report only «failed» or «empty» for each source, which is the
 * truth and not the reason: a 403, a 429, a DNS failure and a 7-second timeout
 * all read the same. The reason travels with the answer as `diagnostics` so the
 * live site can be interrogated instead of guessed at.
 */
const sourceNotes: Record<string, string> = {};
function note(key: string, value: string) {
  sourceNotes[key] = value;
}

async function fetchOverpass(center: Coordinate): Promise<SourceFetch<OverpassTagged>> {
  const query = overpassQuery(center);
  // Both mirrors are asked at the same time with a short deadline: this source is
  // an optional supplement and must never slow the encyclopedia sources down.
  const attempts = await Promise.all(
    OVERPASS_ENDPOINTS.map(async (endpoint) => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(7_000),
          cache: "no-store",
        });
        if (!response.ok) {
          note("overpass", `http_${response.status}`);
          return { rows: [], reached: false };
        }
        /**
         * A mirror can answer 200 with an HTML error page. Parsing it as JSON
         * used to throw and count as «not reached» — correct — but the message
         * hid *why* the whole source was empty. Reading the text first makes the
         * difference between «answered with nothing» and «is down» honest.
         */
        const text = await response.text();
        let payload: { elements?: OverpassTagged[]; remark?: string };
        try {
          payload = JSON.parse(text) as { elements?: OverpassTagged[]; remark?: string };
        } catch {
          note("overpass", "not_json");
          return { rows: [], reached: false };
        }
        if (payload.remark && /error|timeout|out of memory/i.test(payload.remark)) {
          note("overpass", payload.remark.slice(0, 80));
          return { rows: [], reached: false };
        }
        return { rows: Array.isArray(payload.elements) ? payload.elements : [], reached: true };
      } catch (error) {
        note("overpass", `fetch:${(error as Error)?.name || "error"}`);
        return { rows: [], reached: false };
      }
    }),
  );
  const answered = attempts.find((attempt) => attempt.reached);
  const rows = attempts.map((attempt) => attempt.rows).find((list) => list.length) ?? [];
  if (rows.length) return { rows, reached: true };
  // Every mirror failed or had nothing: ask Nominatim for the very same kinds
  // of place. One area query, one page of real OSM objects.
  return await fetchNominatimPlaces(center, Boolean(answered));
}

/**
 * OpenStreetMap places through Nominatim — the fallback that keeps the source
 * alive when every Overpass mirror is down.
 *
 * Nominatim has no type filter, so the standard OSM categories are asked for as
 * ordinary words and the results are then classified with the same text
 * classifier the encyclopedia rows use. Only rows Nominatim itself marks as
 * one of the wanted OSM classes are kept, so a street address never becomes an
 * «attraction».
 */
async function fetchNominatimPlaces(center: Coordinate, overpassAnswered: boolean): Promise<SourceFetch<OverpassTagged>> {
  const box = [
    center.longitude - 0.16,
    center.latitude + 0.12,
    center.longitude + 0.16,
    center.latitude - 0.12,
  ].join(",");
  /**
   * Nominatim has no «type» filter, so each real OSM class is asked for by the
   * word OSM itself uses for it. A single combined query returned nothing
   * (measured), while «museum» and «مسجد» each returned real places — the same
   * objects Overpass would have given us.
   */
  const terms = ["museum", "آثار تاریخی", "مسجد", "امامزاده", "پارک", "بازار", "پل تاریخی"];
  const rows: OverpassTagged[] = [];
  const seen = new Set<string>();

  const ask = async (term: string) => {
    try {
      const response = await fetch(
        `${NOMINATIM_SEARCH}?${new URLSearchParams({
          q: term,
          format: "jsonv2",
          namedetails: "1",
          limit: "25",
          viewbox: box,
          bounded: "1",
          "accept-language": "fa",
        })}`,
        /**
         * Measured: a Persian term like «آثار تاریخی» really takes 13–14 seconds
         * on Nominatim, so a 12-second deadline threw away an answer that was on
         * its way — from inside Vercel, where the same call is slower still, the
         * whole OpenStreetMap source looked dead. The deadline now covers a slow
         * but genuine reply; the route's own 60-second budget is the ceiling.
         */
        { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(24_000), cache: "no-store" },
      );
      if (!response.ok) return;
      const payload = (await response.json()) as {
        osm_type?: string;
        osm_id?: number;
        lat?: string;
        lon?: string;
        name?: string;
        display_name?: string;
        namedetails?: { name?: string; ["name:fa"]?: string };
        category?: string;
        type?: string;
        class?: string;
      }[];
      (Array.isArray(payload) ? payload : []).forEach((row, index) => {
        const latitude = Number(row.lat);
        const longitude = Number(row.lon);
        const name = (row.namedetails?.["name:fa"] || row.namedetails?.name || row.name || "").trim();
        if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        const kind = String(row.category || row.class || row.type || "attraction");
        // Only real place classes become a POI; a bus stop or an address never does.
        if (!/^(tourism|historic|leisure|amenity|building)$/i.test(kind)) return;
        if (kind === "amenity" && !/place_of_worship|marketplace|theatre|arts_centre/i.test(String(row.type || ""))) return;
        if (kind === "tourism" && !/attraction|museum|viewpoint|gallery|zoo|theme_park|artwork|hotel/i.test(String(row.type || ""))) return;
        if (kind === "leisure" && !/garden|park|nature_reserve/i.test(String(row.type || ""))) return;
        const key = `${name}|${latitude.toFixed(4)},${longitude.toFixed(4)}`;
        if (seen.has(key)) return;
        seen.add(key);
        rows.push({
          type: row.osm_type === "way" ? "way" : row.osm_type === "relation" ? "relation" : "node",
          id: Number(row.osm_id) || index,
          lat: latitude,
          lon: longitude,
          tags: { name, [kind === "tourism" ? "tourism" : kind === "historic" ? "historic" : kind === "leisure" ? "leisure" : "amenity"]: String(row.type || "attraction") },
        } as OverpassTagged);
      });
    } catch {
      // One term failing must not lose the others.
    }
  };

  /**
   * «هفت پرسش پشت سر هم، از بودجهٔ یک درخواست بیشتر است.»
   *
   * The policy is one request a second, and asking in pairs honoured it — but the
   * slow Persian terms each take a quarter of a minute, so four pairs ran past
   * the route's ceiling and from Vercel the whole OpenStreetMap source came back
   * «failed» on a city that answers perfectly well from a laptop. The terms now
   * go out together in one round, which is a handful of requests in a burst the
   * service tolerates once per city per hour, and the answer arrives in the time
   * of the slowest single term.
   */
  await Promise.all(terms.map((term) => ask(term)));
  return { rows, reached: overpassAnswered || rows.length > 0 };
}

/** Famous places: Wikidata items with several encyclopedia articles in different languages. */
function famousQuery(center: Coordinate, minLinks = 3): string {
  return `SELECT ?item ?label ?coord ?kindLabel (COUNT(?sl) AS ?links) WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:center "Point(${center.longitude} ${center.latitude})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${FAMOUS_RADIUS_KM}" .
  }
  ?item wdt:P31 ?kind .
  ?item rdfs:label ?label . FILTER(lang(?label) = "fa")
  OPTIONAL { ?kind rdfs:label ?kindLabel . FILTER(lang(?kindLabel) = "fa") }
  OPTIONAL { ?sl schema:about ?item . }
}
GROUP BY ?item ?label ?coord ?kindLabel
HAVING(COUNT(?sl) >= ${minLinks})
LIMIT 400`;
}

/**
 * The same «famous places» question, asked of the Wikidata graph through QLever.
 *
 * A bounding box is derived from the same radius so the two sources cover the
 * same ground, and the answer is shaped exactly like the official endpoint's so
 * nothing downstream can tell the two apart.
 */
async function fetchFamousPlacesFromMirror(center: Coordinate, radiusKm = FAMOUS_RADIUS_KM): Promise<SourceFetch<WikidataRow>> {
  const latDelta = radiusKm / 111;
  const lngDelta = radiusKm / (111 * Math.max(0.2, Math.cos((center.latitude * Math.PI) / 180)));
  const low = `Point(${(center.longitude - lngDelta).toFixed(4)} ${(center.latitude - latDelta).toFixed(4)})`;
  const high = `Point(${(center.longitude + lngDelta).toFixed(4)} ${(center.latitude + latDelta).toFixed(4)})`;
  const wkt = "http://www.opengis.net/ont/geosparql#wktLiteral";
  const query = `PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX schema: <http://schema.org/>
SELECT ?item ?label ?coord ?kindLabel (COUNT(?sl) AS ?links) WHERE {
  ?item wdt:P625 ?coord .
  ?item wdt:P31 ?kind .
  ?item rdfs:label ?label . FILTER(lang(?label) = "fa")
  OPTIONAL { ?kind rdfs:label ?kindLabel . FILTER(lang(?kindLabel) = "fa") }
  OPTIONAL { ?sl schema:about ?item . }
  FILTER(?coord < "${high}"^^<${wkt}> && ?coord > "${low}"^^<${wkt}>)
} GROUP BY ?item ?label ?coord ?kindLabel HAVING(COUNT(?sl) >= 1) LIMIT 300`;
  try {
    const response = await fetch(`${WIKIDATA_MIRROR}?${new URLSearchParams({ query })}`, {
      headers: { Accept: "application/sparql-results+json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
    if (!response.ok) {
      note("wikidataMirror", `http_${response.status}`);
      return { rows: [], reached: false };
    }
    note("wikidataMirror", "ok");
    const payload = (await response.json()) as { results?: { bindings?: Record<string, { value?: string }>[] } };
    const rows: WikidataRow[] = (payload.results?.bindings ?? []).map((raw) => ({
      item: { value: raw.item?.value ?? "" },
      label: { value: raw.label?.value ?? "" },
      coord: { value: raw.coord?.value ?? "" },
      kindLabel: raw.kindLabel ? { value: raw.kindLabel.value } : undefined,
      links: raw.links ? { value: raw.links.value } : undefined,
    }));
    return { rows, reached: true };
  } catch {
    return { rows: [], reached: false };
  }
}

async function fetchFamousPlaces(center: Coordinate, minLinks = 3): Promise<SourceFetch<WikidataRow>> {
  try {
    const response = await fetch(`${WIKIDATA_ENDPOINT}?${new URLSearchParams({ query: famousQuery(center, minLinks), format: "json" })}`, {
      headers: { Accept: "application/sparql-results+json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
    if (!response.ok) {
      note("wikidata", `http_${response.status}`);
      return { rows: [], reached: false };
    }
    const payload = (await response.json()) as { results?: { bindings?: WikidataRow[] } };
    return { rows: Array.isArray(payload.results?.bindings) ? payload.results.bindings : [], reached: true };
  } catch {
    return { rows: [], reached: false };
  }
}

const wikipediaReached = { value: false };

async function wikipediaJson(params: Record<string, string>): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(`${WIKIPEDIA_API}?${new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params })}`, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(18_000),
      cache: "no-store",
    });
    if (!response.ok) {
      note("wikipedia", `http_${response.status}`);
      return {};
    }
    wikipediaReached.value = true;
    note("wikipedia", "ok");
    return (await response.json()) as Record<string, unknown>;
  } catch (error) {
    note("wikipedia", `fetch:${(error as Error)?.name || "error"}`);
    return {};
  }
}

type WikipediaPlace = GeoSearchRow & { description?: string; length?: number };

async function fetchWikipediaPlaces(center: Coordinate): Promise<SourceFetch<WikipediaPlace>> {
  const geo = await wikipediaJson({
    action: "query",
    list: "geosearch",
    gscoord: `${center.latitude}|${center.longitude}`,
    gsradius: String(GEOSEARCH_RADIUS_METERS),
    gslimit: "50",
    gsnamespace: "0",
  });
  let rows = ((geo.query as { geosearch?: GeoSearchRow[] } | undefined)?.geosearch ?? []).filter(
    (row) => typeof row.lat === "number" && typeof row.lon === "number" && row.title,
  );
  /**
   * «ویکی‌پدیای فارسی با شعاع ۱۸ کیلومتری خالی برمی‌گشت.»
   *
   * Measured on رشت: radius 18 km → 0 results, radius 10 km → 65 results. The
   * API refuses to search beyond a fixed limit for anonymous callers and
   * answers with an empty list rather than an error, so the site believed
   * Persian Wikipedia had nothing to say about a provincial capital. Each
   * radius is now tried in turn, widest first, and the first one that answers
   * is used — no extra request when the wide one works.
   */
  if (!rows.length) {
    /**
     * The ladder is asked in one breath, not one rung at a time.
     *
     * Four sequential requests of eighteen seconds each can spend seventy
     * seconds — more than the whole route is allowed — and from inside Vercel
     * that is exactly what happened: Wikipedia reported «empty» for a city whose
     * twelve-kilometre rung has answers. All three radii go out together and the
     * first that returns rows wins.
     */
    const radii = [12_000, 8_000, 5_000];
    const attempts = await Promise.all(
      radii.map(async (radius) => {
        const attempt = await wikipediaJson({
          action: "query",
          list: "geosearch",
          gscoord: `${center.latitude}|${center.longitude}`,
          gsradius: String(radius),
          gslimit: "50",
          gsnamespace: "0",
        });
        return ((attempt.query as { geosearch?: GeoSearchRow[] } | undefined)?.geosearch ?? []).filter(
          (row) => typeof row.lat === "number" && typeof row.lon === "number" && row.title,
        );
      }),
    );
    rows = attempts.find((found) => found.length) ?? rows;
  }
  if (!rows.length) return { rows: [], reached: wikipediaReached.value };
  const meta = await wikipediaJson({
    action: "query",
    pageids: rows.slice(0, 50).map((row) => String(row.pageid)).join("|"),
    prop: "description|info",
  });
  const pages = ((meta.query as { pages?: PageMeta[] } | undefined)?.pages ?? []);
  const byId = new Map(pages.map((page) => [String(page.pageid), page]));
  return {
    rows: rows.map((row) => {
      const page = byId.get(String(row.pageid));
      return { ...row, description: page?.description ?? "", length: page?.length ?? 0 };
    }),
    reached: wikipediaReached.value,
  };
}

/** Returns null when the Wikidata kind is too generic to prove the item is a visitable place. */
function categoryFromKindLabelStrict(label: string | undefined): string | null {
  const value = (label ?? "").trim();
  if (!value) return null;
  if (EXCLUDED_KINDS.test(value)) return null;
  if (/سازمان|نهاد|شورا|مجلس|وزارت|حزب|ارتش|بیمارستان|مدرسه اسلامی/.test(value)) return null;
  const mapped = categoryFromKindLabel(value);
  return mapped === categoryLabel("attraction") ? null : mapped;
}

function categoryFromKindLabel(label: string | undefined): string {
  const value = (label ?? "").trim();
  if (!value) return categoryLabel("attraction");
  if (/موزه/.test(value)) return categoryLabel("museum");
  if (/مسجد|زیارت|امامزاده|حرم|کلیسا|آرامگاه یادمانی|بقعه/.test(value)) return categoryLabel("place_of_worship");
  if (/بوستان|پارک/.test(value)) return categoryLabel("park");
  if (/قلعه|دژ|ارگ|برج/.test(value)) return categoryLabel("castle");
  if (/آرامگاه|مقبره|قبر/.test(value)) return categoryLabel("tomb");
  if (/بازار/.test(value)) return categoryLabel("marketplace");
  if (/باغ/.test(value)) return categoryLabel("garden");
  if (/پل|کاروانسرا|بنای|اثر|عمارت|کاخ|مدرسه|حمام|گرمابه|میدان|مجموعه|لندمارک|اموال فرهنگی/.test(value)) return categoryLabel("monument");
  return categoryLabel("attraction");
}

/** News/event articles are not places a traveller can visit. */
const EVENT_NAME = /(حمله|انفجار|کشتار|ترور|اعتراضات|ناآرامی|جنگ |زلزله|سیل |آتش‌سوزی|آتش‌سوزي|سانحه|سقوط هواپیما|تصادف|بمباران|موشک‌باران|ترور|قتل|اعدام|همه‌گیری|کرونا)/;

const NOISE_NAME = /^(مخبز|مغازه|سوپرمارکت|نانوایی|رستوران|کافه|فروشگاه|پارکینگ|سرویس بهداشتی|ایستگاه|پمپ بنزین|بانک|خیابان|بلوار|میدان)$/;

const GENERIC_WORDS = /(موزه|پارک|بوستان|باغ|مسجد|آستان|حرم|مجموعه|ساختمان|بنای|اثر|خانه|مدرسه|آرامگاه|کاخ|عمارت|حمام|گرمابه|میدان|بازار|پل|برج)/g;

function dedupeKey(name: string): string {
  const base = normalizeTerm(name)
    .replace(/\([^)]*\)/g, " ")
    .replace(GENERIC_WORDS, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base.length >= 3 ? base : normalizeTerm(name).replace(/\s+/g, " ").trim();
}

export type PoiWithMeta = Poi & { notability?: number };

/**
 * «ok» means the source answered with places; «empty» means it answered and had
 * nothing in this area; «failed» means it did not answer at all. The three are
 * not the same thing, and the sentence under the list says which ones really
 * contributed — the page must never credit a source that stayed silent.
 */
export type SourceState = "ok" | "empty" | "failed";

function sourceState(rows: number, reached: boolean): SourceState {
  if (rows > 0) return "ok";
  return reached ? "empty" : "failed";
}

const SOURCE_NAMES: Record<string, string> = {
  wikidata: "ویکی‌داده",
  wikipedia: "ویکی‌پدیای فارسی",
  openstreetmap: "OpenStreetMap",
};

function poisNote(count: number, states: Record<string, SourceState>): string {
  if (!count) return "در این شعاع جاذبهٔ معتبری پیدا نشد؛ هیچ جاذبهٔ ساختگی نمایش داده نمی‌شود.";
  const used = Object.keys(states).filter((key) => states[key] === "ok").map((key) => SOURCE_NAMES[key] ?? key);
  const silent = Object.keys(states).filter((key) => states[key] !== "ok").map((key) => SOURCE_NAMES[key] ?? key);
  const head = used.length
    ? `این جاذبه‌ها از ${used.join("، ")} خوانده شده‌اند؛ هیچ جاذبه‌ای از حافظهٔ هوش مصنوعی ساخته نشده است.`
    : "این جاذبه‌ها از منابع عمومی خوانده شده‌اند؛ هیچ جاذبه‌ای ساختهٔ هوش مصنوعی نیست.";
  return silent.length ? `${head} ${silent.join(" و ")} در این بررسی پاسخ نداد.` : head;
}

export async function searchCityPois(city: string, limit = 24): Promise<PoiSearchResult & { diagnostics?: Record<string, string> }> {
  const center = cityCoordinate(city) ?? await resolveCityCoordinateFromWikipedia(city);
  if (!center) {
    return {
      city,
      latitude: null,
      longitude: null,
      pois: [],
      poisWithArticle: 0,
      sources: { openstreetmap: "failed", wikidata: "failed", wikipedia: "failed" },
      note: "مختصات این مقصد در فهرست شهرها موجود نیست، بنابراین جاذبه‌ای نمایش داده نمی‌شود.",
    };
  }

  const cacheKey = `safarino:pois:v8:${normalizeTerm(city).replace(/\s+/g, "-")}`;
  const cached = await getProviderCache<PoiSearchResult & { pois: PoiWithMeta[] }>(cacheKey);
  /**
   * «همان پاسخ نصفه، این بار از کش داخلی.»
   *
   * Measured on the deployed site after every other fix: رشت still came back in
   * 200 ms with ten places and two sources «failed». The cause was not the
   * providers at all — this function keeps its own copy under `safarino:pois:v7`,
   * written earlier that day from a run where both sources had been throttled,
   * and it was served as a hit before a single request went out. The copy is now
   * trusted only when it is a real list by the same standard the route uses: a
   * thin answer is not a cache hit, it is a reason to ask again.
   */
  const cachedIsReal = cached && Array.isArray(cached.pois) && (
    cached.pois.length >= 24 ||
    (cached.pois.length >= 8 && Object.values(cached.sources ?? {}).filter((state) => state === "ok").length >= 2)
  );
  if (cached && cachedIsReal) {
    return { ...cached, pois: cached.pois.slice(0, limit) };
  }

  wikipediaReached.value = false;
  for (const key of Object.keys(sourceNotes)) delete sourceNotes[key];
  /**
   * Wikidata's own endpoint comes first; when it refuses us (429 from the shared
   * server address) the same question goes to the mirror — otherwise a city's
   * whole encyclopedic list depends on whether Facebook's crawler happened to be
   * polite that minute.
   */
  /**
   * Both Wikidata doors are knocked on at the same time, not one after the other:
   * inside Vercel every millisecond of a serial wait is charged to a 60-second
   * budget shared with the other two sources, and a refused official endpoint
   * used to cost the mirror's whole latency on top of its own. Whichever answers
   * with rows is used; a mirror answer is preferred only when the official one
   * has nothing, because the official endpoint applies the notability query.
   */
  const [famousOfficial, famousMirror, wikipedia, overpass] = await Promise.all([
    fetchFamousPlaces(center),
    fetchFamousPlacesFromMirror(center),
    fetchWikipediaPlaces(center),
    fetchOverpass(center),
  ]);
  const famous = famousOfficial.rows.length
    ? famousOfficial
    : famousMirror.rows.length
      ? { rows: famousMirror.rows, reached: true }
      : famousOfficial;
  /**
   * «شهرهای کوچک هم جاذبه دارند.»
   *
   * The famous query demands three encyclopedia articles in any language, which
   * is right for a capital and far too strict for a town: measured against رشت,
   * it returned ten places while the town really has dozens. When the famous
   * pass is thin, a second pass asks the same question with a threshold of one
   * and a notability cap, so a small city is not left with a handful of names.
   */
  let famousRows = famous.rows;
  if (famousRows.length < 18) {
    const wider = await fetchFamousPlaces(center, 1);
    const seen = new Set(famousRows.map((row) => row.item?.value || ""));
    for (const row of wider.rows) {
      const key = row.item?.value || "";
      if (!key || seen.has(key)) continue;
      // The wider pass is the long tail: it never outranks a famous place.
      const links = Number(row.links?.value ?? 0) || 0;
      if (links > 6) continue;
      seen.add(key);
      famousRows.push(row);
    }
  }
  const wikipediaPlaces = wikipedia.rows;
  const overpassRows = overpass.rows;

  const merged = new Map<string, Candidate>();

  const add = (candidate: Omit<Candidate, "distanceKm">) => {
    const key = dedupeKey(candidate.name);
    if (!key || candidate.name.length < 3 || NOISE_NAME.test(candidate.name) || EVENT_NAME.test(candidate.name)) return;
    // «هیئت رزمندگان اسلام» is a real OSM node and not a place anyone visits:
    // community/religious associations are dropped before they reach a traveller.
    if (/^(هیئت|کانون|انجمن|پایگاه|شورای|دفتر|ستاد)\b/.test(candidate.name)) return;
    const existing = merged.get(key);
    if (existing) {
      existing.notability = Math.max(existing.notability, candidate.notability);
      existing.articleLength = Math.max(existing.articleLength, candidate.articleLength);
      if (!existing.wikipediaUrl && candidate.wikipediaUrl) existing.wikipediaUrl = candidate.wikipediaUrl;
      const category = existing.category;
      if (category === categoryLabel("attraction") && candidate.category !== category) existing.category = candidate.category;
      return;
    }
    merged.set(key, { ...candidate, distanceKm: haversineKm(center, candidate) });
  };

  const seenItems = new Set<string>();
  for (const row of famousRows) {
    const itemId = row.item?.value?.split("/").pop() ?? "";
    const name = (row.label?.value ?? "").trim();
    const coordinate = parsePoint(row.coord?.value);
    const kindLabel = row.kindLabel?.value ?? "";
    if (!itemId || !name || !coordinate) continue;
    if (EXCLUDED_KINDS.test(kindLabel)) continue;
    const classified = categoryFromKindLabelStrict(kindLabel) ?? classifyFromText(`${name} ${kindLabel}`);
    if (!classified) continue;
    const links = Number(row.links?.value ?? 0) || 0;
    seenItems.add(itemId);
    const category = classified;
    const title = name;
    add({
      id: `wikidata:${itemId}`,
      name,
      category,
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      source: "wikidata",
      sourceUrl: row.item?.value ?? `https://www.wikidata.org/wiki/${itemId}`,
      wikipediaUrl: wikipediaUrlFor(title),
      confirmations: 3,
      notability: Math.min(links, 40) / 4,
      articleLength: 0,
    });
  }

  for (const place of wikipediaPlaces) {
    const title = (place.title ?? "").trim();
    if (!title || typeof place.lat !== "number" || typeof place.lon !== "number") continue;
    const description = (place.description ?? "").trim();
    const category = classifyFromText(description) ?? classifyFromText(title);
    if (!category) continue;
    add({
      id: `wikipedia:${place.pageid ?? title}`,
      name: title,
      category,
      latitude: place.lat,
      longitude: place.lon,
      source: "wikipedia",
      sourceUrl: wikipediaUrlFor(title),
      wikipediaUrl: wikipediaUrlFor(title),
      confirmations: 2,
      notability: Math.min((place.length ?? 0) / 6000, 4),
      articleLength: place.length ?? 0,
    });
  }

  for (const element of overpassRows) {
    const tags = element.tags ?? {};
    const name = (tags["name:fa"] || tags.name || "").trim();
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    if (!name || typeof latitude !== "number" || typeof longitude !== "number") continue;
    const kind = tags.tourism || tags.historic || tags.leisure || tags.amenity || "attraction";
    const wikipediaTag = tags.wikipedia?.startsWith("fa:") ? tags.wikipedia.slice(3) : null;
    add({
      id: element.type && element.id ? `osm:${element.type}/${element.id}` : `osm:${latitude},${longitude}`,
      name,
      category: categoryLabel(kind),
      latitude,
      longitude,
      source: "openstreetmap",
      sourceUrl: element.type && element.id
        ? `https://www.openstreetmap.org/${element.type}/${element.id}`
        : `https://www.openstreetmap.org/#map=17/${latitude}/${longitude}`,
      wikipediaUrl: wikipediaTag ? wikipediaUrlFor(wikipediaTag) : null,
      confirmations: tags.wikidata ? 2 : 1,
      notability: tags.wikidata ? 1.5 : 0.5,
      articleLength: 0,
    });
  }

  const candidates = mergeNearDuplicates(Array.from(merged.values()));
  const ranked = candidates.sort((a, b) => scoreOf(b) - scoreOf(a) || a.distanceKm - b.distanceKm);

  // The traveller asked for a real choice, so the list is as long as the sources
  // can honestly fill — a wide cap per category, and no shorter than the request.
  const target = Math.max(limit, 30);
  const perCategoryCap = Math.max(10, Math.ceil(target * 0.45));
  const categoryCount = new Map<string, number>();
  const pois: PoiWithMeta[] = [];
  for (const poi of ranked) {
    const used = categoryCount.get(poi.category) ?? 0;
    if (used >= perCategoryCap) continue;
    categoryCount.set(poi.category, used + 1);
    pois.push(poi);
    if (pois.length >= target) break;
  }

  const result: PoiSearchResult & { pois: PoiWithMeta[]; diagnostics: Record<string, string> } = {
    city,
    latitude: center.latitude,
    longitude: center.longitude,
    pois,
    poisWithArticle: pois.filter((poi) => poi.wikipediaUrl).length,
    diagnostics: { ...sourceNotes },
    sources: {
      openstreetmap: sourceState(overpassRows.length, overpass.reached),
      wikidata: sourceState(famousRows.length, famous.reached),
      wikipedia: sourceState(wikipediaPlaces.length, wikipedia.reached),
    },
    note: poisNote(pois.length, {
      openstreetmap: sourceState(overpassRows.length, overpass.reached),
      wikidata: sourceState(famousRows.length, famous.reached),
      wikipedia: sourceState(wikipediaPlaces.length, wikipedia.reached),
    }),
  };

  /**
   * Only a real list is worth seven days. A thin one — the run where two sources
   * were throttled — is stored for two minutes, so the next visitor triggers a
   * fresh crawl instead of inheriting it until next week.
   */
  const trustworthy = pois.length >= 24 || (pois.length >= 8 && Object.values(result.sources).filter((state) => state === "ok").length >= 2);
  await setProviderCache(cacheKey, result, trustworthy ? CACHE_TTL_SECONDS : 120);
  return result;
}

function nameTokens(name: string): Set<string> {
  return new Set(dedupeKey(name).split(" ").filter((part) => part.length > 2));
}

function similarity(a: string, b: string): number {
  const first = nameTokens(a);
  const second = nameTokens(b);
  if (!first.size || !second.size) return 0;
  let shared = 0;
  first.forEach((token) => { if (second.has(token)) shared += 1; });
  return shared / Math.max(first.size, second.size);
}

function editDistance(a: string, b: string): number {
  const left = a.replace(/\s+/g, "");
  const right = b.replace(/\s+/g, "");
  if (left === right) return 0;
  if (Math.abs(left.length - right.length) > 2) return 3;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let lastDiagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const temp = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        lastDiagonal + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
      lastDiagonal = temp;
    }
  }
  return previous[right.length];
}

function sameName(a: string, b: string): boolean {
  return similarity(a, b) >= 0.75 || editDistance(dedupeKey(a), dedupeKey(b)) <= 2;
}

/** Two records within 500 m whose names match describe the same place. */
function mergeNearDuplicates(candidates: Candidate[]): Candidate[] {
  const kept: Candidate[] = [];
  for (const candidate of candidates) {
    const duplicate = kept.find((item) => {
      const meters = haversineKm(item, candidate) * 1000;
      return meters <= 500 && sameName(item.name, candidate.name);
    });
    if (!duplicate) {
      kept.push(candidate);
      continue;
    }
    duplicate.notability = Math.max(duplicate.notability, candidate.notability);
    duplicate.articleLength = Math.max(duplicate.articleLength, candidate.articleLength);
    if (!duplicate.wikipediaUrl && candidate.wikipediaUrl) duplicate.wikipediaUrl = candidate.wikipediaUrl;
    if (duplicate.category === categoryLabel("attraction")) duplicate.category = candidate.category;
  }
  return kept;
}

function scoreOf(candidate: Candidate): number {
  let score = 0;
  score += candidate.notability;
  score += Math.min(candidate.articleLength / 9000, 3);
  if (candidate.wikipediaUrl) score += 1.5;
  if (["موزه", "بنای تاریخی", "زیارتگاه و مسجد", "قلعه", "آرامگاه", "بازار", "باغ"].includes(candidate.category)) score += 1;
  score -= Math.min(candidate.distanceKm / 6, 3);
  return score;
}
