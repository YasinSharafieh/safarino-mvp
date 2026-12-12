/**
 * The photographic layer.
 *
 * Four scenes, generated for this product and served from the site itself (no
 * third-party image host — those are slow or blocked inside Iran). Each one is
 * paired with a scrim in CSS, so white type stays readable on top of it in both
 * themes, and the small copy is used on phones so a traveller on a 3G link is
 * never made to download a desktop picture.
 *
 * They are decorative: every scene is wrapped in a link or a card that says
 * what it is, so nothing important is conveyed by the photograph alone.
 */
export const SCENES = {
  /** A train arriving at blue hour — the hero of the ticket step. */
  hero: { src: "/scenes/hero-night-train.jpg", small: "/scenes/hero-night-train-sm.jpg", alt: "قطار مسافربری در سکوی ایستگاه، غروب" },
  /** A boutique hotel courtyard at dusk — the accommodation step. */
  stay: { src: "/scenes/stay-courtyard.jpg", small: "/scenes/stay-courtyard-sm.jpg", alt: "حیاط یک اقامتگاه سنتی ایران، غروب" },
  /** A desert road at dusk — the car / road-trip card. */
  road: { src: "/scenes/road-dusk.jpg", small: "/scenes/road-dusk-sm.jpg", alt: "جادهٔ کویر در غروب، از داخل خودرو" },
  /** A bazaar corridor in golden light — the planning / itinerary step. */
  bazaar: { src: "/scenes/bazaar-light.jpg", small: "/scenes/bazaar-light-sm.jpg", alt: "راستهٔ بازار سنتی ایران در نور طلایی" },
} as const;

export type SceneName = keyof typeof SCENES;

export function sceneFor(name: SceneName) {
  return SCENES[name];
}
