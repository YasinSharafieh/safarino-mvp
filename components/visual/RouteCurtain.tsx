"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import BrandMark from "@/components/BrandMark";

/**
 * The page-to-page curtain.
 *
 * Next's router swaps a screen in one frame — correct, but it feels like a
 * glitch on a slow phone, especially when the next page has to think. This is
 * the brand's answer: the top of the logo (a road with its dashes running) draws
 * itself across the screen while the next page is on its way, and withdraws the
 * moment the new route has painted.
 *
 * It only listens to `next/link` clicks, so a refresh, a back button or a
 * browser history move never shows it — and if a navigation is instant, the
 * curtain appears for a single frame at most because the pathname changes on the
 * very next tick.
 */
export default function RouteCurtain() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer: number | undefined;

    const onNavigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin) return;
      /* Same page, different hash: the browser scrolls, nothing is fetched. */
      if (url.pathname === location.pathname && url.search === location.search) return;
      setVisible(true);
      timer = window.setTimeout(() => setVisible(false), 6000); // never traps the screen
    };

    document.addEventListener("click", onNavigate);
    return () => {
      document.removeEventListener("click", onNavigate);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  /* A new route arrived: the curtain withdraws. */
  useEffect(() => {
    setVisible(false);
  }, [pathname]);

  if (!visible) return null;

  return (
    <div className="rc-curtain fixed inset-x-0 top-0 z-[60]" aria-hidden>
      <div className="relative h-1.5 overflow-hidden bg-gradient-to-l from-cyan-600 via-sky-500 to-teal-500">
        <span className="rc-dash" />
      </div>
      <div className="rc-plate">
        <BrandMark size={34} />
        <span className="text-[11px] font-black tracking-wide text-cyan-800">در راهیم…</span>
      </div>
    </div>
  );
}
