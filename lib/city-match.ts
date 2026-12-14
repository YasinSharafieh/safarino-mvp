/**
 * «دو اسم، یک شهر.» — one way to compare two city names.
 *
 * The site had this comparison inlined in a page or two, and the places that
 * needed it did not have it: the accommodation step compared a stored room's
 * city with the trip's destination by exact string, so «ماسوله» from one trip
 * outranked «رشت» of the current one. Every comparison now goes through here, so
 * «خرم‌آباد» and «خرم آباد» and «خرماباد» are one city everywhere.
 */

/** Strips spacing, half-spaces, Arabic/Persian letter variants and casing. */
export function cityKey(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\u200c/g, "")
    .replace(/[\s\u00a0]+/g, "")
    .replace(/\u064a/g, "\u06cc")
    .replace(/\u0643/g, "\u06a9")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, "")
    .toLowerCase();
}

/**
 * True when both names mean the same city. An empty side is **not** a match:
 * a page that has no city yet must ask, not assume.
 */
export function sameCityName(first: string | null | undefined, second: string | null | undefined): boolean {
  const a = cityKey(first);
  const b = cityKey(second);
  if (!a || !b) return false;
  return a === b;
}
