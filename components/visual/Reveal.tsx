"use client";

/**
 * Reveal on scroll — one observer for the whole page, re-armed on every route.
 *
 * Instead of a motion wrapper per card (which costs a React tree per element and
 * makes a hundred-result list stutter), this mounts once and marks every
 * `[data-reveal]` element it can see. The animation itself is pure CSS
 * (`app/globals.css`), so:
 *   - it costs nothing while scrolling,
 *   - it is skipped entirely when the traveller asked for reduced motion,
 *   - it still shows the content if JavaScript never runs (the observer only
 *     *adds* the visible state; a `<noscript>` rule keeps everything visible).
 *
 * It lives in the root layout, so it survives a page change — and that is exactly
 * why it now re-arms on `pathname`. Before, it observed only the nodes that
 * existed when the site first loaded: a page opened afterwards (the quiz, the
 * plan, the trip book) was marked `reveal-ready` but never observed, so its first
 * block stayed at `opacity: 0`. The result was a page that appeared *blank* until
 * the traveller scrolled or reloaded. One dependency, no blank pages.
 */
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export default function Reveal() {
  const pathname = usePathname();

  useEffect(() => {
    let observer: IntersectionObserver | undefined;
    let timer: number | undefined;

    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced || typeof IntersectionObserver === "undefined" || !nodes.length) {
      nodes.forEach((node) => node.setAttribute("data-reveal", "in"));
      return;
    }

    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).setAttribute("data-reveal", "in");
          observer?.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 },
    );

    // Arm the animation only now that something is really watching; until this
    // class exists every marked element is plainly visible.
    document.documentElement.classList.add("reveal-ready");

    nodes.forEach((node) => {
      // Anything already on screen is shown at once: the entrance is a flourish,
      // never a gate in front of the content.
      const box = node.getBoundingClientRect();
      if (box.top < window.innerHeight * 0.92) node.setAttribute("data-reveal", "in");
      else observer!.observe(node);
    });

    // Content that arrives later (search results, plans) joins on the next tick.
    timer = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>('[data-reveal=""]').forEach((node) => observer!.observe(node));
    }, 600);

    return () => {
      if (timer) window.clearTimeout(timer);
      observer?.disconnect();
      document.documentElement.classList.remove("reveal-ready");
    };
  }, [pathname]);

  return null;
}
