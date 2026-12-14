"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/**
 * Dark / light switch.
 *
 * The choice is remembered on the device and applied to <html data-theme>, so
 * every page — including the parts rendered before the toggle is visible — comes
 * up in the same theme. The first paint is handled by a tiny inline script in
 * the layout, so the page never flashes the wrong colours.
 */
export const THEME_KEY = "safarino-theme";

export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const current = (document.documentElement.dataset.theme || localStorage.getItem(THEME_KEY) || "light") as "dark" | "light";
    setTheme(current === "dark" ? "dark" : "light");
    setReady(true);
  }, []);

  const apply = (next: "dark" | "light") => {
    setTheme(next);
    /*
     * One frame of "cold" paint: every transition on the page is muted for the
     * ~40ms the theme flips, so the whole document changes colour together
     * instead of a card arriving at the new palette while its neighbour is still
     * halfway through a 400ms fade. Then the flag is removed, and the site keeps
     * its (short) transitions for everything else.
     */
    const root = document.documentElement;
    root.classList.add("theme-sweep");
    root.dataset.theme = next;
    window.setTimeout(() => root.classList.remove("theme-sweep"), 60);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Private mode: the theme still changes for this visit.
    }
  };

  const next = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => apply(next)}
      aria-label={next === "light" ? "تغییر به حالت روشن" : "تغییر به حالت تاریک"}
      title={next === "light" ? "حالت روشن" : "حالت تاریک"}
      className={`group inline-flex items-center gap-1.5 rounded-xl border border-slate-900/10 bg-white font-bold text-slate-600 transition hover:border-cyan-500/40 hover:text-cyan-700 hover:shadow-sm ${
        compact ? "h-9 w-9 justify-center" : "px-2.5 py-2 text-[11px]"
      }`}
    >
      {/* The icon shows what you will get, not what you have. */}
      {ready && next === "light" ? <Sun className="h-4 w-4 text-turquoise-700" /> : <Moon className="h-4 w-4 text-cyan-700" />}
      {compact ? null : <span className="hidden sm:inline">{ready && next === "light" ? "روشن" : "تاریک"}</span>}
    </button>
  );
}
