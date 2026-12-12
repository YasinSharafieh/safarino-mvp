"use client";

import dynamic from "next/dynamic";

/**
 * «همسفر» — the floating orb, loaded after the page is already usable.
 *
 * It is the only thing in the layout that carries the animation library, so it
 * used to put that weight on the first load of every one of the site's pages —
 * paid by a traveller who may never open the orb. Importing it lazily keeps the
 * library in its own chunk: the orb appears a moment after the page is
 * interactive, which is exactly when someone could want it, and nothing above
 * the fold ever waits for it.
 */
const TripCompanion = dynamic(() => import("@/components/TripCompanion"), { ssr: false });

export default function LazyCompanion() {
  return <TripCompanion />;
}
