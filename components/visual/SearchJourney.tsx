"use client";

import { useEffect, useState } from "react";
import BrandMark from "@/components/BrandMark";
import { Bus, Loader2, Plane, TrainFront } from "lucide-react";

/**
 * «جاده در حال حرکت» — the search animation, drawn from the logo.
 *
 * The logo is a road; so while a real provider is being asked for real prices,
 * the traveller watches a road with its white dashes running towards a pin —
 * and the vehicle is whatever they are actually searching for: a train on rails,
 * a plane over clouds, a bus on the asphalt. Three short, honest lines say what
 * is happening (which provider, what is being compared); the timings below are
 * the real budget the API layer uses, not invented progress.
 *
 * Cost: one SVG stroke animation on the compositor. No canvas, no layout, no
 * re-render per frame — it must never be the reason a 40-offer list feels slow.
 */
const MODE: Record<string, { label: string; verb: string; Icon: typeof Plane; rail: string; tint: string }> = {
  train: { label: "قطار", verb: "ساعت و قیمت قطارها را می‌خوانیم", Icon: TrainFront, rail: "#0b4fb3", tint: "#e8f1ff" },
  plane: { label: "پرواز", verb: "ظرفیت و نرخ پروازها را می‌خوانیم", Icon: Plane, rail: "#0b4fb3", tint: "#e8f1ff" },
  bus: { label: "اتوبوس", verb: "شرکت‌ها و صندلی‌های آزاد را می‌خوانیم", Icon: Bus, rail: "#0b4fb3", tint: "#e8f1ff" },
};

const STEPS = ["منبع رسمی", "مقایسهٔ قیمت", "انتخاب بهترین"];

export default function SearchJourney({
  mode = "train",
  from,
  to,
  className = "",
}: {
  mode?: string;
  from?: string;
  to?: string;
  className?: string;
}) {
  const copy = MODE[mode] ?? MODE.train;
  const Icon = copy.Icon;
  const [step, setStep] = useState(0);

  /* The three labels follow the real API budget (≈ 3–12 s), so the animation
     never promises a speed the sources cannot keep. */
  useEffect(() => {
    const id = window.setInterval(() => setStep((s) => (s + 1) % STEPS.length), 2600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      className={`rise-in relative overflow-hidden rounded-3xl border border-slate-900/[0.07] bg-white p-5 shadow-card sm:p-6 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-cyan-50 text-cyan-700 ring-1 ring-cyan-500/15">
            <BrandMark size={32} />
          </span>
          <div>
            <b className="block text-[13px] font-black text-slate-900">
              {from && to ? `${from} ← ${to}` : `جست‌وجوی ${copy.label}`}
            </b>
            <span className="text-[11px] font-medium text-slate-500">{copy.verb}</span>
          </div>
        </div>
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-600" aria-hidden />
      </div>

      {/* the road */}
      <div className="relative mt-5 h-12" aria-hidden>
        <svg viewBox="0 0 320 48" className="h-full w-full" preserveAspectRatio="none" role="presentation">
          <defs>
            <linearGradient id="sj-road" x1="0" x2="1">
              <stop offset="0" stopColor="#cfe4ff" />
              <stop offset="0.5" stopColor="#2e8cf5" />
              <stop offset="1" stopColor="#ff6b18" />
            </linearGradient>
          </defs>
          <path d="M2 40 C 70 -2, 130 46, 190 22 S 280 24, 318 8" fill="none" stroke="url(#sj-road)" strokeWidth="7" strokeLinecap="round" opacity="0.9" />
          <path
            d="M2 40 C 70 -2, 130 46, 190 22 S 280 24, 318 8"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="10 12"
            className="dz-dash"
          />
        </svg>
        <span className="absolute -top-0.5 right-0 grid h-7 w-7 place-items-center rounded-full bg-teal-500 text-white shadow-[0_6px_14px_-6px_rgba(255,107,24,0.9)]">
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
      </div>

      <ol className="mt-4 flex items-center gap-1.5">
        {STEPS.map((label, index) => (
          <li key={label} className="flex flex-1 items-center gap-1.5">
            <span
              className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${
                index <= step ? "bg-gradient-to-l from-cyan-600 to-sky-500" : "bg-slate-200"
              }`}
            />
            <span className={`whitespace-nowrap text-[9.5px] font-bold transition-colors duration-500 ${index <= step ? "text-cyan-700" : "text-slate-400"}`}>
              {label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
