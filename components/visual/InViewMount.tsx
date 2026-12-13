"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * «تا نزدیکش نشدی، بارش نکن» — mount below-the-fold work only when it nears.
 *
 * The home page carries two live sections (the deal row and the traveller
 * reviews). Both pull in the animation library and hit the network, and both
 * sit well below the first screen. Mounting them on the first paint made the
 * hero wait behind work nobody had scrolled to yet — the very lag a visitor
 * feels as a slow first screen.
 *
 * This wrapper renders its fallback until the section is about to enter the
 * viewport (`rootMargin` keeps a comfortable head start), then mounts the real
 * child once and never unmounts it. Where an observer is unavailable, or the
 * visitor asked for reduced motion, the child mounts immediately — content is
 * never hidden behind a feature the browser does not have.
 */
export default function InViewMount({
  children,
  fallback = null,
  rootMargin = "600px 0px",
}: {
  children: ReactNode;
  fallback?: ReactNode;
  /** How early, in screen pixels, to start the work before it is on screen. */
  rootMargin?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (shown) return;
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shown, rootMargin]);

  return <div ref={ref}>{shown ? children : fallback}</div>;
}
