"use client";

/**
 * The thin gradient line at the very top of the page.
 *
 * Two honest jobs: it tells a traveller how long the page they are on really is
 * (some phases are four screens tall on a phone), and it gives the product the
 * polish every modern site has. It reads `scrollY` inside a rAF tick, never a
 * React state per pixel.
 */
import { useEffect, useRef } from "react";

export default function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const paint = () => {
      frame = 0;
      const node = bar.current;
      if (!node) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      node.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] print:hidden">
      <div
        ref={bar}
        className="h-full origin-right scale-x-0 bg-gradient-to-l from-turquoise-400 via-teal-400 to-cyan-300"
        style={{ boxShadow: "0 0 12px rgba(169,125,255,0.8)" }}
      />
    </div>
  );
}
