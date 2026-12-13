/**
 * Round 57 — «صفحهٔ اول، و همان قیمت‌های واقعی» — the front page's honesty and its speed.
 *
 * The promise: the home page names only the sources the product really reads,
 * it does not make the first screen wait behind its own live sections, and the
 * hero photograph is fetched first. These assertions fail the build when:
 *
 *   - the trust strip stops reading the single source list (and could drift),
 *   - a source shown on the front page has no mark shipped under /public,
 *   - the two live sections mount on the first paint again (the lag returns),
 *   - the deferred wrapper would hide its content behind a missing feature.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const page = readFileSync("app/page.tsx", "utf8");
const sourceLogo = readFileSync("components/SourceLogo.tsx", "utf8");
const inView = readFileSync("components/visual/InViewMount.tsx", "utf8");

/* 1. The provider list is built from the one map — never typed out per page. */
assert.match(sourceLogo, /export const SOURCE_LIST/, "SourceLogo must export one source list");
assert.match(sourceLogo, /Object\.entries\(SOURCE_LOGOS\)/, "SOURCE_LIST must be derived from the one logo map");

/* 2. The front page renders that list, so it can never name a source the product dropped. */
assert.match(page, /from "@\/components\/SourceLogo"/, "the home page must read the source list from SourceLogo");
assert.match(page, /SOURCE_LIST\.map/, "the trust strip must render SOURCE_LIST, not a hand-typed list");

/* 3. Every source the strip shows has its mark actually shipped under /public. */
const logos = Array.from(sourceLogo.matchAll(/src:\s*"(\/providers\/[^"]+)"/g)).map((match) => match[1]);
assert.ok(logos.length >= 6, "the site must ship the provider marks it shows");
for (const src of logos) assert.ok(existsSync(`public${src}`), `missing shipped mark: ${src}`);

/* 4. The two live, below-the-fold sections mount only when the traveller nears them. */
assert.match(page, /import InViewMount from "@\/components\/visual\/InViewMount"/, "the home page must use InViewMount");
assert.match(page, /<InViewMount[\s\S]*?<HomeDeals \/>/, "the deal row must mount through InViewMount");
assert.match(page, /<InViewMount[\s\S]*?<HomeReviews \/>/, "the reviews must mount through InViewMount");

/* 5. The wrapper never hides content behind a feature the browser does not have. */
assert.match(inView, /IntersectionObserver === "undefined"/, "InViewMount must mount immediately without an observer");
assert.match(inView, /observer\.disconnect\(\)/, "InViewMount must stop watching once mounted");

/* 6. The hero photograph is fetched first — it is the largest thing on screen. */
assert.match(page, /fetchPriority="high"/, "the hero photograph must be fetched first");

console.log("✅ round 57: the front page names only real, shipped sources, mounts its live sections when neared, and fetches the hero first");
