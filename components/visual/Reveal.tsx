"use client";

/**
 * Reveal on scroll — one observer for the whole page.
 *
 * Instead of a motion wrapper per card (which costs a React tree per element and
 * makes a hundred-result list stutter), this mounts once and marks every
 * `[data-reveal]` element it can see. The animation itself is pure CSS
 * (`app/globals.css`), so:
 *   - it costs nothing while scrolling,
 *   - it is skipped entirely when the traveller asked for reduced motion,
 *   - it still shows the content if JavaScript never runs (the observer only
 *     *adds* the visible state; a `<noscript>` rule keeps everything visible).
 */
import { useEffect } from "react";

export default function Reveal() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!nodes.length) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof IntersectionObserver === "undefined") {
      nodes.forEach((node) => node.setAttribute("data-reveal", "in"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).setAttribute("data-reveal", "in");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 },
    );

    // Arm the animation only now that something is really watching; until this
    // class exists every marked element is plainly visible.
    document.documentElement.classList.add("reveal-ready");
    nodes.forEach((node) => observer.observe(node));

    // Content that arrives later (search results, plans) joins on the next tick.
    const timer = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>('[data-reveal=""]').forEach((node) => observer.observe(node));
    }, 600);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.documentElement.classList.remove("reveal-ready");
    };
  }, []);

  return null;
}
