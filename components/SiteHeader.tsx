"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Home, Sparkles } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import OriginSwitch from "@/components/OriginSwitch";
import BrandMark from "@/components/BrandMark";
import TripStatus from "@/components/TripStatus";

type Props = {
  /** Extra buttons for the page (they sit next to the theme switch). */
  actions?: ReactNode;
  /** Hide the shortcuts on very busy pages. */
  minimal?: boolean;

};

/**
 * The same top bar on every page.
 *
 * Three things are always reachable from here — the logo (home), the start of
 * the flow, and the theme — so a traveller can never get stuck.
 *
 * The shortcuts are `next/link`, not plain anchors: an anchor throws the whole
 * app away and downloads it again, while `Link` keeps the shell and fetches only
 * the screen that changed.
 */
export default function SiteHeader({
  actions,
  minimal = false,
}: Props) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <>
      {/* One bar, the same on every page. It is the site's navigation, not a
          decoration that changes with the first screen of whatever page the
          traveller landed on. */}
      <header className="site-header sticky top-0 z-50 border-b border-slate-900/[0.06] bg-white/85 backdrop-blur-xl supports-[backdrop-filter]:bg-white/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="group flex items-center gap-2"
              aria-label="سفرینو — صفحهٔ اصلی"
            >
              <BrandMark
                size={38}
                priority
                className="transition group-hover:-translate-y-0.5"
              />
              {/* The lockup is drawn in the site's own inks — it is the same object
                on every page, so it is never re-coloured by the header. */}
              <span className="brand-lockup flex flex-col leading-none">
                <b className="brand-word text-[17px] font-black tracking-tight text-cyan-700">
                  سفری<span className="text-teal-700">نو</span>
                </b>
                <small className="mt-0.5 hidden text-[9px] font-bold tracking-[0.2em] text-slate-400 sm:block">
                  PLAN · GO · EXPERIENCE
                </small>
              </span>
            </Link>

            {!minimal ? (
              <nav
                aria-label="بخش‌های اصلی"
                className="ms-2 hidden items-center gap-0.5 md:flex"
              >
                <Link
                  href="/start"
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-bold text-slate-600 transition hover:bg-cyan-50 hover:text-cyan-700"
                >
                  <Compass className="h-4 w-4" strokeWidth={2.2} />
                  برنامه‌ریزی
                </Link>
                <Link
                  href="/discover"
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-bold text-slate-600 transition hover:bg-cyan-50 hover:text-cyan-700"
                >
                  <Sparkles className="h-4 w-4" strokeWidth={2.2} />
                  کشف مقصد
                </Link>
              </nav>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="min-w-0">
              <OriginSwitch />
            </div>
            {actions}
            {!isHome ? (
              <Link
                href="/"
                className="hidden h-9 w-9 place-items-center rounded-xl border border-slate-900/10 bg-white text-slate-500 transition hover:border-cyan-500/40 hover:text-cyan-700 sm:grid"
                aria-label="بازگشت به صفحهٔ اصلی"
              >
                <Home className="h-4 w-4" />
              </Link>
            ) : null}
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      {/* On a wide screen the two destinations live in the bar itself. On a phone
          the bar has room for the logo, the origin and the theme — so they get
          their own row underneath, in the same language as the step rail. */}
      {!minimal ? (
        <nav
          aria-label="بخش‌های اصلی"
          className="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 pt-2 md:hidden"
        >
          <Link
            href="/start"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[color:var(--line)] bg-[color:var(--surface-strong)] px-3 py-2 text-[12px] font-bold text-[color:var(--ink)] transition active:scale-[0.99] active:border-[color:var(--brand)]"
          >
            <Compass className="h-4 w-4" strokeWidth={2.2} />
            برنامه‌ریزی
          </Link>
          <Link
            href="/discover"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[color:var(--line)] bg-[color:var(--surface-strong)] px-3 py-2 text-[12px] font-bold text-[color:var(--ink)] transition active:scale-[0.99] active:border-[color:var(--brand)]"
          >
            <Sparkles className="h-4 w-4" strokeWidth={2.2} />
            کشف مقصد
          </Link>
        </nav>
      ) : null}

      {/* The trip's own line, directly under the bar it belongs to. It is not part
        of the sticky band, so it never covers the page as the traveller reads. */}
      <TripStatus />
    </>
  );
}
