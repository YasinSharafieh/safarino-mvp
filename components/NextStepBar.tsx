"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Info } from "lucide-react";

type Props = {
  /** What is chosen so far, e.g. «قطار رجا · ۸:۴۰ · ۱٬۲۰۰٬۰۰۰ تومان». */
  summary: string;
  /** A one-line explanation of the next step. */
  hint?: string;
  href: string;
  ctaLabel: string;
  /** When false the button is shown but cannot be pressed, with `blockedNote`. */
  ready?: boolean;
  blockedNote?: string;
  /** Optional secondary action, e.g. «بدون اقامتگاه ادامه بده». */
  secondary?: { label: string; onClick: () => void };
};

/**
 * The way forward, always in reach.
 *
 * Ticket and room lists can be long, and asking a traveller to scroll to the
 * very bottom of a hundred results to find «ادامه» is how people get stuck.
 * This bar stays at the bottom of the screen on every step of the flow: it says
 * what has been chosen and takes the traveller to the next step from anywhere
 * on the page.
 */
export default function NextStepBar({ summary, hint, href, ctaLabel, ready = true, blockedNote, secondary }: Props) {
  return (
    <motion.div
      initial={{ y: 80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="action-bar pointer-events-none fixed inset-x-0 bottom-0 z-40 print:hidden"
    >
      <div className="pointer-events-auto mx-auto w-full max-w-6xl px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className="relative flex flex-wrap items-center gap-2 overflow-hidden rounded-[20px] border border-slate-900/10 bg-white/90 px-3 py-2.5 shadow-[0_-18px_50px_-26px_rgba(12,42,84,0.45)] backdrop-blur-2xl sm:gap-3 sm:px-4">
          {/* A hairline of colour along the top edge — the bar reads as one object
              with the page instead of a black strip glued to the bottom. */}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-cyan-300/60 to-transparent" />
          <span className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-400/15 text-emerald-600">
              <Check className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <b className="block truncate text-[11px] font-black text-slate-900 sm:text-xs">{summary}</b>
              <span className="mt-0.5 flex items-center gap-1 text-[10.5px] leading-4 text-slate-400">
                <Info className="hidden h-2.5 w-2.5 shrink-0 sm:block" />
                <span className="line-clamp-1 sm:truncate">{ready ? hint || "مرحلهٔ بعد آماده است." : blockedNote || "برای ادامه یک گزینه را انتخاب کن."}</span>
              </span>
            </span>
          </span>

          {secondary ? (
            <button
              type="button"
              onClick={secondary.onClick}
              className="order-3 min-w-0 flex-1 rounded-xl border border-slate-900/12 bg-slate-100 px-2.5 py-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-200 sm:order-2 sm:flex-none sm:border-white/15 sm:bg-white/5 sm:px-3 sm:py-2 sm:text-[10px] sm:text-slate-200 sm:hover:bg-white/10"
            >
              {secondary.label}
            </button>
          ) : null}

          {ready ? (
            <Link
              href={href}
              className="btn-primary order-2 min-w-0 flex-[1.4] !justify-center !rounded-xl !px-3 !py-2.5 !text-[11.5px] sm:order-3 sm:flex-none sm:!px-5 sm:!py-2.5 sm:!text-xs"
            >
              {ctaLabel}
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="order-2 inline-flex shrink-0 cursor-not-allowed items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-[11px] font-extrabold text-slate-500 sm:order-3 sm:px-5 sm:py-2.5 sm:text-xs"
            >
              {ctaLabel}
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}
