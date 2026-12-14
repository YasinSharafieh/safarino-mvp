import { Check, Route } from "lucide-react";
import { JOURNEY_STEPS } from "@/lib/site-facts";

/**
 * «نقشهٔ راه سفر» — the same five steps on every page.
 *
 * It used to have four steps and call the fourth one «برنامه نهایی», while the
 * schedule lived on `/plan` and the real trip book lived on `/itinerary`; a
 * traveller could not tell which one was «the plan». The steps now come from
 * `JOURNEY_STEPS` in `lib/site-facts`, are named by what the traveller receives,
 * and every phase points at its own step:
 *
 *   ۱ مقصد و تاریخ → ۲ بلیت → ۳ اقامتگاه → ۴ برنامهٔ روزها → ۵ دفترچهٔ سفر
 *
 * A step is ticked only when the traveller really did it — `done` is passed in by
 * the page from the shared trip (a chosen ticket, a chosen stay), not guessed
 * from the step number.
 */
export type StepNumber = 1 | 2 | 3 | 4 | 5;

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵"];
const fa = (value: number) => FA_DIGITS[value] ?? String(value);

export default function TravelSteps({
  current,
  /** Which steps the traveller has really completed, from the shared trip. */
  done = [],
}: {
  current: StepNumber;
  done?: StepNumber[];
}) {
  // «۳ از ۵» — the count is the steps the traveller really finished, plus the one
  // they are standing on, capped at five. It used to be implicit (colours only),
  // so a traveller could not say in words how far along they were.
  // «X از ۵» is the phase the traveller stands on — the same number the header
  // pill prints — so the strip and the bar above it never tell two stories.
  const reached = Math.min(5, Math.max(1, current));
  const percent = Math.round((reached / 5) * 100);
  return (
    <nav aria-label="مراحل برنامه‌ریزی سفر" className="mx-auto mb-2 mt-8 w-full max-w-5xl print:hidden">
      <div className="mb-2 step-rail px-1" aria-hidden>
        {[1, 2, 3, 4, 5].map((id) => (
          <span key={id} className="step-dot">
            <i style={{ width: id <= reached ? "100%" : "0%" }} className="transition-all duration-700" />
          </span>
        ))}
      </div>
      <div className="mb-1.5 flex items-center justify-between gap-3 px-1">
        <span className="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-400">
          <Route className="h-3 w-3 text-cyan-700" />
          مرحلهٔ <b className="font-black text-cyan-700">{fa(current)}</b> از ۵ — {JOURNEY_STEPS[current - 1]?.label}
        </span>
        <span className="flex items-center gap-2">
          <span className="hidden h-1 w-24 overflow-hidden rounded-full bg-white/10 sm:block">
            <span className="block h-full rounded-full bg-gradient-to-l from-cyan-300 to-teal-400 transition-all duration-500" style={{ width: `${percent}%` }} />
          </span>
          <b className="rounded-full border border-cyan-500/30 bg-cyan-50 px-2 py-0.5 text-[10px] font-black tabular-nums text-cyan-800">
            {fa(reached)} از ۵
          </b>
        </span>
      </div>
      <ol className="glass grid grid-cols-5 gap-1 p-2 sm:gap-2 sm:p-3">
        {JOURNEY_STEPS.map((step, index) => {
          const id = (index + 1) as StepNumber;
          const isActive = id === current;
          const isComplete = done.includes(id) || id < current;
          return (
            <li key={step.href} className="min-w-0">
              <a
                href={step.href}
                aria-current={isActive ? "step" : undefined}
                title={`${step.number}. ${step.label} — ${step.promise}`}
                aria-label={`${step.number}. ${step.label}`}
                className={`flex h-full items-center justify-center gap-1.5 rounded-xl border px-1 py-2.5 text-center transition sm:gap-2.5 sm:px-2 ${
                  isActive
                    ? "border-cyan-600 bg-cyan-600 text-white shadow-glow"
                    : isComplete
                      ? "border-emerald-400/15 bg-emerald-400/5 text-emerald-600 hover:bg-emerald-400/10"
                      : "border-slate-900/[0.07] bg-white text-slate-600 hover:border-cyan-500/30 hover:text-cyan-700"
                }`}
              >
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] font-black ${
                    isActive
                      ? "border-cyan-600 bg-cyan-600 text-white"
                      : isComplete
                        ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-600"
                        : "border-slate-900/10 bg-slate-50 text-slate-500"
                  }`}
                >
                  {isComplete && !isActive ? <Check className="h-3.5 w-3.5" /> : step.number}
                </span>
                {/* On a phone the number and the tick carry the step; the label would be
                    truncated to three letters, which is worse than no label. */}
                <span className="hidden min-w-0 truncate text-[10.5px] font-bold sm:inline sm:text-[11px]">{step.label}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
