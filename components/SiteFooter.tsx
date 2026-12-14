import Link from "next/link";
import { ArrowUpLeft, Bus, Building2, CalendarRange, Compass, MapPinned, Plane, TrainFront, Wallet } from "lucide-react";
import { siteUrl } from "@/lib/site";

/**
 * The footer — one row of destinations, not four columns of prose.
 *
 * Every link that used to be here still is; the difference is that the columns
 * are now grouped by *what a traveller is doing* (plan / book / learn) and the
 * paragraphs have become labels. Nothing links to a page that does not exist.
 */
const GROUPS: { title: string; icon: typeof Compass; items: { label: string; href: string }[] }[] = [
  {
    title: "برنامه‌ریزی",
    icon: MapPinned,
    items: [
      { label: "شروع سفر", href: "/start" },
      { label: "مبدأ و مقصد", href: "/start/cities" },
      { label: "پیشنهاد مقصد", href: "/quiz" },
      { label: "کشف شهرها", href: "/discover" },
    ],
  },
  {
    title: "خرید و هزینه",
    icon: Wallet,
    items: [
      { label: "حمل‌ونقل", href: "/transport" },
      { label: "اقامتگاه", href: "/accommodation" },
      { label: "برنامهٔ روزبه‌روز", href: "/itinerary" },
      { label: "تقسیم بودجه", href: "/plan" },
    ],
  },
  {
    title: "دربارهٔ سفرینو",
    icon: Compass,
    items: [
      { label: "چرا سفرینو", href: "/#why" },
      { label: "منابع زنده", href: "/#sources" },
      { label: "پرسش‌های متداول", href: "/#faq" },
      { label: "وضعیت داده‌ها", href: "/status" },
    ],
  },
];

const MODES = [
  { label: "قطار", href: "/transport", icon: TrainFront },
  { label: "هواپیما", href: "/transport", icon: Plane },
  { label: "اتوبوس", href: "/transport", icon: Bus },
  { label: "اقامتگاه", href: "/accommodation", icon: Building2 },
  { label: "برنامهٔ سفر", href: "/itinerary", icon: CalendarRange },
];

export default function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-slate-900/[0.07] bg-white/60">
      {/* The road, in one line: the modes the product actually reads prices for. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-5 py-5">
        <span className="me-1 text-[11px] font-black text-slate-500">مسیرهای پررفتوآمد</span>
        {MODES.map((mode) => {
          const Icon = mode.icon;
          return (
            <Link
              key={mode.href}
              href={mode.href}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-900/[0.08] bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:-translate-y-0.5 hover:border-cyan-500/40 hover:text-cyan-700"
            >
              <Icon className="h-3.5 w-3.5 text-cyan-600" />
              {mode.label}
            </Link>
          );
        })}
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 border-t border-slate-900/[0.06] px-5 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Link href="/" className="flex items-center gap-2.5" aria-label="سفرینو — صفحهٔ اصلی">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-900/[0.06]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/safarino-mark-96.png" alt="" width={26} height={26} className="h-6 w-6 object-contain" />
            </span>
            <span className="flex flex-col leading-none">
              <b className="text-base font-black text-slate-900">سفرینو</b>
              <small className="mt-0.5 text-[10px] font-bold tracking-[0.22em] text-cyan-700">PLAN · GO · EXPERIENCE</small>
            </span>
          </Link>
          <p className="mt-3 max-w-[16rem] text-[11px] leading-6 text-slate-500">
            برنامه‌ریز سفر ایران؛ قیمت‌ها از منبع رسمی، بدون ثبت‌نام.
          </p>
        </div>

        {GROUPS.map((group) => {
          const Icon = group.icon;
          return (
            <div key={group.title}>
              <b className="flex items-center gap-1.5 text-[12px] font-black text-slate-900">
                <Icon className="h-3.5 w-3.5 text-cyan-600" />
                {group.title}
              </b>
              <ul className="mt-3 space-y-1.5">
                {group.items.map((item) => (
                  <li key={item.label}>
                    <Link className="inline-flex min-h-[26px] items-center text-[11.5px] text-slate-600 transition hover:text-cyan-700" href={item.href}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <div className="border-t border-slate-900/[0.06] px-5 py-4" role="contentinfo" aria-label="پانوشت سفرینو">
        <p className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[10.5px] leading-6 text-slate-500">
          <span>© سفرینو — رزرو و پرداخت در سایت ارائه‌دهنده انجام می‌شود.</span>
          <span aria-hidden className="hidden h-3 w-px bg-slate-300 sm:block" />
          <a href={siteUrl() + "/status"} className="inline-flex min-h-[24px] items-center font-bold text-slate-600 underline decoration-dotted underline-offset-4 hover:text-cyan-700">
            تازگی داده‌ها
          </a>
          <ArrowUpLeft className="h-3 w-3 text-slate-400" aria-hidden />
        </p>
      </div>
    </footer>
  );
}
