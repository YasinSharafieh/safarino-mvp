"use client";

import SnapshotKeeper from "@/components/SnapshotKeeper";
import ThemeToggle from "@/components/ThemeToggle";
import ResumeTripPrompt from "@/components/ResumeTripPrompt";
import SourceLogo, { SOURCE_LIST } from "@/components/SourceLogo";
import InViewMount from "@/components/visual/InViewMount";
import { SITE_FACTS, homeStats } from "@/lib/site-facts";

import { useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarDays,
  Car,
  Check,
  Compass,
  FileDown,
  MapPin,
  Menu,
  Plane,
  Route,
  ShieldCheck,
  Sparkles,
  Sun,
  Ticket,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";

/* The two live sections that sit below the fold — the deal row and the
   traveller reviews — are the only parts of this page that need the animation
   library. Loading them apart from the page keeps that library out of the first
   load; each shows its own skeleton until it arrives, so nothing shifts. */
const HomeDeals = dynamic(() => import("@/components/HomeDeals"), {
  ssr: false,
  loading: () => <div className="shimmer h-64 rounded-3xl" />,
});
const HomeReviews = dynamic(() => import("@/components/HomeReviews"), {
  ssr: false,
  loading: () => <div className="shimmer h-56 rounded-3xl" />,
});

/* ------------------------------------------------------------------ data */

const NAV_LINKS = [
  { label: "کشف مقصد", href: "/discover" },
  { label: "پیشنهادهای ویژه", href: "#deals" },
  { label: "چرا سفرینو", href: "#why" },
  { label: "هوش سفرینو", href: "#ai" },
  { label: "پرسش‌ها", href: "#faq" },
];

/** Every number here is a fact about the product, not a marketing guess. */
/**
 * The home page's numbers come from `SITE_FACTS`, never from a typed string: if
 * the city list grows to ۲۱۱, the front page says ۲۱۱ the same day.
 */
const STATS = homeStats();

const BENTO_CARDS = [
  {
    id: "plan",
    title: "برنامهٔ روزبه‌روز، ساخته‌شده از جای واقعی",
    desc: "برای هر روز، دیدنی‌های واقعی شهر را با فاصله و زمان رانندگی می‌چیند؛ نه لیست کلیشه‌ای.",
    icon: CalendarDays,
    span: "md:col-span-4 md:row-span-2",
    tone: "from-cyan-400/20 via-sky-500/10 to-transparent",
    bullets: ["مکان‌ها از ویکی‌پدیا، ویکی‌دیتا و نقشهٔ نشان", "مرتب‌شده بر اساس فاصله", "بدون مکان تکراری"],
  },
  {
    id: "car",
    title: "هزینهٔ کامل ماشین شخصی",
    desc: "مسافت واقعی مبدأ تا مقصد، مصرف بنزین و عوارض؛ همه با فرض‌های خودتان و قابل ویرایش.",
    icon: Car,
    span: "md:col-span-2",
    tone: "from-emerald-400/20 via-teal-500/10 to-transparent",
  },
  {
    id: "tickets",
    title: "بلیت قطار، هواپیما و اتوبوس",
    desc: "قیمت و ساعت از منابع رسمی، همراه با لینک خرید همان بلیت.",
    icon: Ticket,
    span: "md:col-span-2",
    tone: "from-sky-400/20 via-teal-500/10 to-transparent",
  },
  {
    id: "stay",
    title: "اقامتگاه از چند منبع",
    desc: "هتل، خانهٔ سنتی، ویلا و سوئیت؛ تکراری‌ها حذف می‌شوند و منبع هر کارت مشخص است.",
    icon: Building2,
    span: "md:col-span-2",
    tone: "from-cyan-400/20 via-teal-500/10 to-transparent",
  },
  {
    id: "budget",
    title: "تقسیم شفاف بودجه",
    desc: "هر عدد یا از منبع آمده یا «تخمین با فرض شما» برچسب خورده است.",
    icon: Wallet,
    span: "md:col-span-2",
    tone: "from-emerald-400/20 via-sky-500/10 to-transparent",
  },
  {
    id: "share",
    title: "دفترچهٔ سفر و لینک اشتراکی",
    desc: "برنامه را به PDF و به لینک تبدیل کن و برای همسفرانت بفرست.",
    icon: FileDown,
    span: "md:col-span-2",
    tone: "from-sky-400/20 via-cyan-500/10 to-transparent",
  },
  {
    id: "offline",
    title: "بدون اینترنت هم می‌ماند",
    desc: "برنامه در گوشی ذخیره می‌شود؛ در جاده هم باز می‌شود.",
    icon: WifiOff,
    span: "md:col-span-2",
    tone: "from-teal-400/20 via-cyan-500/10 to-transparent",
  },
];

const WHY_US = [
  { title: "بدون ثبت‌نام", desc: "هیچ حسابی نمی‌خواهد؛ انتخاب‌ها روی دستگاه خودتان می‌مانند.", icon: ShieldCheck },
  { title: "قیمت با برچسب منبع", desc: "لحظه‌ای، ذخیره‌شده یا تخمین — همیشه مشخص است.", icon: BadgeCheck },
  { title: "خرید از سایت اصلی", desc: "سفرینو پرداخت نمی‌گیرد؛ به صفحهٔ رسمی ارائه‌دهنده می‌روید.", icon: Ticket },
  { title: "همه‌چیز داخل ایران", desc: "شهرها، مسیرها، اقامتگاه و پیشنهادها؛ بدون مقصد خارجی.", icon: MapPin },
];

const FAQ = [
  {
    q: "برای استفاده باید ثبت‌نام کنم؟",
    a: "نه. سفرینو حساب کاربری ندارد؛ انتخاب‌های شما (مبدأ، مقصد، تاریخ، اقامتگاه) روی همین دستگاه ذخیره می‌شود و به هیچ سروری نمی‌رود.",
  },
  {
    q: "قیمت‌هایی که می‌بینم واقعی است؟",
    a: "بله. قیمت بلیت و اقامتگاه از منابع رسمی خوانده می‌شود و اگر از نسخهٔ ذخیره‌شده آمده باشد، همان‌جا برچسب می‌خورد. رزرو و پرداخت در سایت همان ارائه‌دهنده انجام می‌شود.",
  },
  {
    q: "اگر با ماشین شخصی سفر کنم، فقط فاصله را می‌گوید؟",
    a: "نه. مسافت واقعی جاده، مصرف سوخت، عوارض و پارکینگ با فرض‌های خودتان (قابل ویرایش) حساب می‌شود و در تقسیم هزینه می‌آید.",
  },
  {
    q: "برنامه سفر چه چیزی دارد؟",
    a: "برنامهٔ روزبه‌روز با دیدنی‌های واقعی شهر، فاصله و زمان بین آن‌ها، هوای همان روزها (یا میانگین چندساله با برچسب)، فهرست وسایل، تقسیم بودجه و خروجی PDF.",
  },
  {
    q: "سفر خارج از ایران هم هست؟",
    a: "فعلاً نه. سفرینو کاملاً ایران‌محور است: مبدأ، مقصد، اقامتگاه و پیشنهادها فقط شهرهای ایران هستند.",
  },
];

/**
 * The cities a first-time visitor most often has in mind, as a one-press
 * shortcut into the flow. It is a shortcut, not a ranking: every one of these
 * links straight to the same city picker the rest of the site uses, and the
 * «کشف مقصد» link beside it is offered to anyone whose city is not here.
 */
const POPULAR_DESTINATIONS = ["مشهد", "کیش", "اصفهان", "شیراز", "تبریز", "رشت", "یزد", "قشم"];

/* --------------------------------------------------------------- page */

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <main id="main" className="relative overflow-hidden">
      <SnapshotKeeper />
      {/* ---------------------------------------------------- background */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#2c1256_0%,#120a26_55%)]" />
        {/* The hero photograph, pushed far back: it gives the violet sky a
            horizon instead of leaving it a flat gradient. It sits under a heavy
            scrim and is aria-hidden, so it is mood — never content. */}
        <div aria-hidden className="absolute inset-x-0 top-0 h-[46rem] overflow-hidden opacity-[0.42] [mask-image:linear-gradient(to_bottom,#000_0%,#000_45%,transparent_92%)]">
          <picture>
            <source media="(max-width: 640px)" srcSet="/scenes/hero-night-train-sm.jpg" />
            {/* The hero photograph is the largest thing on the first screen, so
                the browser is told to fetch it first and decode it off the main
                thread — the difference between a hero that is already there and
                one that fades in behind the text. */}
            <img
              src="/scenes/hero-night-train.jpg"
              alt=""
              fetchPriority="high"
              decoding="async"
              /* The photo sits inside a min-height box, but an unsized image still
                 shifts the hero text on a slow connection; the size is fixed. */
              width={1600}
              height={900}
              className="h-full w-full object-cover object-[50%_38%] saturate-[0.85]"
            />
          </picture>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(169,125,255,0.22),transparent_60%)]" />
        </div>
        <div className="mesh" />
        <div className="absolute inset-0 grid-lines opacity-70" />
        <div className="aurora">
          <span className="h-[26rem] w-[26rem] -top-24 right-0 bg-teal-500/40 animate-float" />
          <span className="h-[22rem] w-[22rem] top-40 left-0 bg-turquoise-500/30 animate-float [animation-delay:1.5s]" />
          <span className="h-[18rem] w-[18rem] top-[38rem] right-1/3 bg-teal-500/25 animate-float [animation-delay:3s]" />
        </div>
      </div>

      {/* -------------------------------------------------------- navbar */}
      <header className="sticky top-0 z-50 border-b border-white/5 bg-night-900/70 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <a href="/" className="flex items-center gap-2.5">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400 to-teal-600 text-slate-950 shadow-glow">
              <Compass className="h-5 w-5" strokeWidth={2.6} />
            </span>
            <span className="flex flex-col leading-none">
              <b className="text-lg font-black text-white">سفرینو</b>
              <small className="text-[10px] tracking-widest text-slate-400">SAFARINO</small>
            </span>
          </a>

          <ul className="hidden items-center gap-7 lg:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a className="text-sm font-medium text-slate-300 transition hover:text-cyan-300" href={link.href}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2">
            <button
              aria-label={menuOpen ? "بستن منو" : "منو"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="grid h-11 w-11 place-items-center rounded-2xl border border-white/10 bg-white/5 text-slate-200 lg:hidden"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <ThemeToggle />
            <a href="/start" className="btn-primary hidden !px-5 !py-2.5 text-xs lg:inline-flex">
              شروع برنامه‌ریزی
            </a>
          </div>
        </nav>

        {menuOpen && (
          <div className="rise-in mx-auto mt-3 max-w-7xl rounded-2xl border border-white/10 bg-night-800/95 px-5 py-4 backdrop-blur lg:hidden">
            <ul className="flex flex-col gap-3">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a className="block text-sm text-slate-200" href={link.href} onClick={() => setMenuOpen(false)}>
                    {link.label}
                  </a>
                </li>
              ))}
              <li>
                <a href="/start" className="btn-primary w-full" onClick={() => setMenuOpen(false)}>
                  شروع برنامه‌ریزی سفر
                </a>
              </li>
            </ul>
          </div>
        )}
      </header>

      {/* ---------------------------------------------------------- hero */}
      <section className="relative mx-auto max-w-7xl px-5 pb-12 pt-14 sm:pt-20">
        <div className="mx-auto max-w-3xl text-center">
          <span className="eyebrow rise-in mx-auto">
            <Sparkles className="h-3.5 w-3.5" />
            برنامه‌ریز سفر ایران — از انتخاب شهر تا دفترچهٔ سفر
          </span>

          <h1
            className="rise-in mt-6 text-[2.1rem] font-black leading-[1.22] tracking-tight text-white drop-shadow-[0_6px_30px_rgba(10,5,24,0.75)] sm:text-6xl"
            style={{ animationDelay: "80ms" }}
          >
            سفر بعدی‌ات را به <span className="gradient-text">سفرینو</span> بسپار
          </h1>

          <p
            className="rise-in mx-auto mt-5 max-w-2xl text-sm leading-8 text-slate-300 sm:text-base"
            style={{ animationDelay: "160ms" }}
          >
            بگو از کجا می‌آیی و کجا می‌خواهی بروی؛ سفرینو مسیر و فاصلهٔ واقعی، بلیت قطار و هواپیما،
            اقامتگاه از چند منبع و هزینهٔ کل سفر را یک‌جا برایت می‌چیند.
            <br className="hidden sm:block" />
            اگر هنوز مقصد را انتخاب نکرده‌ای، چند سؤال کوتاه و هر بار تازه، شهر مناسب سلیقه‌ات را پیدا می‌کند.
          </p>
        </div>

        {/* ------------------------------------------- start planning block */}
        <div
          className="glass panel-edge rise-in mx-auto mt-10 max-w-4xl overflow-hidden p-5 shadow-card sm:p-8"
          style={{ animationDelay: "240ms" }}
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(169,125,255,0.22),transparent_65%)]" />
          <div className="relative">
            <div className="flex flex-col items-center gap-4 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400 to-teal-600 text-slate-950 shadow-glow">
                <Route className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-black text-white sm:text-xl">شروع برنامه‌ریزی</h2>
                <p className="mt-1.5 text-[11px] leading-6 text-slate-400">
                  یک قدم اول، دو مسیر — هر کدام را انتخاب کنی، بقیهٔ سفر روی همان بنا می‌شود.
                </p>
              </div>

              <a href="/start" className="btn-primary w-full !py-4 text-sm sm:w-auto sm:!px-12">
                شروع برنامه‌ریزی سفر
                <ArrowLeft className="h-4 w-4" />
              </a>

              {/* Three promises, in the order a traveller cares about them —
                  no sign-up, no payment here, and nothing invented. */}
              <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[10.5px] font-bold text-slate-400">
                <li className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> بدون ثبت‌نام</li>
                <li className="flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5 text-turquoise-300" /> پرداخت در سفرینو نیست</li>
                <li className="flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 text-cyan-300" /> هر عدد با منبعش</li>
              </ul>


              {/* The two paths («مبدأ و مقصدم مشخص است» / «هنوز نمی‌دانم») live
                  on /start, where the traveller actually answers them. On the home
                  page they were a second decision in front of the first one. */}
              <p className="text-[10px] leading-5 text-slate-500">
                شهر و تاریخ را همان‌جا می‌گویی؛ اول مبدأ و مقصد، بعد بلیت و اقامتگاه.
              </p>

              {/* Where the numbers come from, at the moment the traveller decides
                  to trust the site: the real marks of the sites every price is
                  read from. The list is the same one the flow's badges are built
                  from, so the front page can never name a source the product has
                  stopped reading. */}
              <div className="mt-6 w-full border-t border-white/10 pt-5">
                <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[10px] font-bold text-slate-400">
                  <BadgeCheck className="h-3.5 w-3.5 text-emerald-300" />
                  قیمت و موجودی همین‌حالا از این منابع رسمی خوانده می‌شود، نه از حافظهٔ مدل.
                </p>
                <ul className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  {SOURCE_LIST.map((source) => (
                    <li
                      key={source.id}
                      className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5"
                    >
                      <SourceLogo id={source.id} size={16} />
                      <span className="text-[10px] font-bold text-slate-300">{source.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* A trip already on this device: the traveller does not start over. */}
        <div className="mx-auto mt-6 max-w-4xl">
          <ResumeTripPrompt />
        </div>

        {/* --------------------------------------------------- stats */}
        <div className="mx-auto mt-10 grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-4">
          {STATS.map((stat, index) => (
            <div
              key={stat.label}
              data-reveal=""
              style={{ "--reveal-delay": `${index * 70}ms` } as CSSProperties}
              className="glass glass-hover p-4 text-center"
            >
              <b className="gradient-text block text-2xl font-black tnum">{stat.value}</b>
              <span className="mx-auto mt-1.5 block h-px w-9 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
              <span className="mt-1.5 block text-[10.5px] leading-5 text-slate-400">{stat.label}</span>
            </div>
          ))}
        </div>

        {/* A one-press shortcut for the traveller who already knows where they
            want to go. It renders on the very first paint — no network, no
            spinner — so the front page is useful before any live price has
            arrived, and every link opens the same city picker the rest of the
            site uses. */}
        <div className="glass mx-auto mt-6 flex max-w-5xl flex-wrap items-center gap-x-2 gap-y-2 p-3.5" data-reveal="">
          <span className="flex items-center gap-1.5 px-1 text-[11px] font-black text-white">
            <Compass className="h-4 w-4 text-cyan-300" />
            مقصدهای پرطرفدار
          </span>
          <span className="hidden h-4 w-px bg-white/10 sm:block" />
          {POPULAR_DESTINATIONS.map((city) => (
            <a
              key={city}
              href={`/start/cities?to=${encodeURIComponent(city)}`}
              className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-bold text-slate-200 transition hover:-translate-y-0.5 hover:border-cyan-300/40 hover:bg-cyan-300/10 hover:text-white"
            >
              {city}
            </a>
          ))}
          <a
            href="/discover"
            className="mr-auto flex items-center gap-1 rounded-full border border-cyan-400/25 bg-cyan-400/[0.07] px-3 py-1.5 text-[11px] font-extrabold text-cyan-100 transition hover:gap-2 hover:bg-cyan-400/15"
          >
            کشف بر پایهٔ سلیقه
            <ArrowLeft className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>

      {/* ------------------------------------------------- bento services */}
      <section id="services" className="relative mx-auto max-w-7xl px-5 py-16">
        <div className="mx-auto max-w-2xl text-center">
          <span className="chip">سفرینو چه می‌کند</span>
          <h2 className="section-title mt-4">همهٔ سفر، در یک پنل شیشه‌ای</h2>
          <p className="mt-4 text-sm leading-8 text-slate-400">
            از انتخاب شهر تا فهرست وسایل و دفترچهٔ PDF؛ هر بخش با دادهٔ واقعی کار می‌کند.
          </p>
        </div>

        <div className="mt-12 grid auto-rows-[minmax(150px,auto)] grid-cols-1 gap-4 md:grid-cols-6">
          {BENTO_CARDS.map((card, index) => {
            const Icon = card.icon;
            return (
              <article
                key={card.id}
                data-reveal=""
                style={{ "--reveal-delay": `${index * 70}ms` } as CSSProperties}
                className={"glass glass-hover panel-edge group overflow-hidden p-6 " + card.span}
              >
                <div className={"pointer-events-none absolute inset-0 bg-gradient-to-bl " + card.tone + " opacity-0 transition duration-500 group-hover:opacity-100"} />
                <div className="relative flex h-full flex-col">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/10 text-cyan-300 transition group-hover:scale-110">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-base font-extrabold text-white">{card.title}</h3>
                  <p className="mt-2 text-xs leading-7 text-slate-400">{card.desc}</p>

                  {card.bullets && (
                    <ul className="mt-auto space-y-2 pt-5">
                      {card.bullets.map((bullet) => (
                        <li key={bullet} className="flex items-center gap-2 text-[11px] text-slate-300">
                          <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* --------------------------------------- a breath of the road */}
      <section className="relative mx-auto max-w-7xl px-5 pb-4" data-reveal="">
        <a href="/discover" className="scene grain group block min-h-[15rem] rounded-[28px] border border-white/10 sm:min-h-[19rem]">
          <picture>
            <source media="(max-width: 640px)" srcSet="/scenes/stay-courtyard-sm.jpg" />
            <img src="/scenes/stay-courtyard.jpg" alt="حیاط یک اقامتگاه سنتی ایران در غروب" loading="lazy" decoding="async" width={1600} height={900} />
          </picture>
          <div className="relative z-[2] flex h-full min-h-[15rem] flex-col justify-end p-6 sm:min-h-[19rem] sm:p-9">
            <span className="eyebrow w-fit"><Sparkles className="h-3.5 w-3.5" /> کشف مقصد</span>
            <h2 className="mt-3 max-w-xl text-xl font-black leading-tight text-white sm:text-3xl">
              مقصد را نمی‌شناسی؟ با سلیقه‌ات انتخابش کن
            </h2>
            <p className="mt-2 max-w-md text-[11px] leading-6 text-white/80 sm:text-sm sm:leading-7">
              {SITE_FACTS.citiesLabel} شهر ایران، هر کدام با هزینهٔ واقعی، دیدنی‌ها و حال‌وهوای خودش.
            </p>
            <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-[11px] font-extrabold text-white backdrop-blur transition group-hover:gap-2.5 group-hover:bg-white/20">
              رفتن به کشف مقصد <ArrowLeft className="h-3.5 w-3.5" />
            </span>
          </div>
        </a>
      </section>

      {/* ------------------------------------------------ live deals */}
      <section id="deals" className="cv-auto relative mx-auto max-w-7xl px-5 py-12">
        {/* The deal row pulls in the animation library and calls the providers.
            It mounts when the traveller nears it, not on the first paint, so the
            hero never waits behind a section that is still off screen. */}
        <InViewMount fallback={<div className="shimmer h-72 rounded-3xl" />}>
          <HomeDeals />
        </InViewMount>
      </section>

      {/* ------------------------------------------------------------ why */}
      <section id="why" className="cv-auto relative mx-auto max-w-7xl px-5 py-16">
        <div className="glass overflow-hidden p-6 sm:p-10">
          <div className="grid items-start gap-8 lg:grid-cols-2">
            <div>
              <span className="chip">چرا سفرینو؟</span>
              <h2 className="section-title mt-4">
                تجربه‌ای که <span className="gradient-text">اعتماد</span> می‌سازد
              </h2>
              <p className="mt-4 text-xs leading-7 text-slate-400">
                سفرینو چیزی را که نمی‌داند حدس نمی‌زند: یا عدد از منبع رسمی می‌آید، یا با برچسب تخمین و قابل ویرایش است.
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {WHY_US.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} data-reveal="" className="glass-soft group p-4 transition hover:border-cyan-300/30">
                      <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-gradient-to-br from-cyan-400/20 to-teal-500/10 text-cyan-200 transition group-hover:scale-105">
                        <Icon className="h-4 w-4" />
                      </span>
                      <b className="mt-2.5 block text-[12.5px] font-bold text-white">{item.title}</b>
                      <p className="mt-1 text-[10.5px] leading-6 text-slate-400">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="glass p-5">
              <div className="flex items-center justify-between">
                <b className="text-sm font-bold text-white">هر عدد، با برچسب خودش</b>
                <span className="chip">شفاف</span>
              </div>

              <ul className="mt-5 space-y-2.5">
                {[
                  { label: "بلیت قطار، هواپیما، اتوبوس", tag: "از منبع، لحظه‌ای", tone: "text-emerald-300 border-emerald-400/25 bg-emerald-400/10", icon: Plane },
                  { label: "اتاق هتل و اقامتگاه", tag: "از منبع، لحظه‌ای", tone: "text-emerald-300 border-emerald-400/25 bg-emerald-400/10", icon: Building2 },
                  { label: "سوخت، عوارض و پارکینگ خودرو", tag: "تخمین با فرض شما", tone: "text-amber-200 border-amber-400/25 bg-amber-400/10", icon: Car },
                  { label: "بلیت ورودی جاذبه‌ها", tag: "تخمین با فرض شما", tone: "text-amber-200 border-amber-400/25 bg-amber-400/10", icon: Ticket },
                  { label: "هوای روزهای سفر", tag: "پیش‌بینی واقعی یا میانگین چندساله", tone: "text-sky-200 border-sky-400/25 bg-sky-400/10", icon: Sun },
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <li key={row.label} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-[11px] text-slate-200">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${row.tone}`}>{row.tag}</span>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-5 flex items-center gap-2 rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.07] p-3 text-[10px] leading-6 text-cyan-100">
                <Check className="h-4 w-4 shrink-0" />
                هیچ قیمتی بدون منبع نمایش داده نمی‌شود؛ اگر منبع در دسترس نباشد، همان را می‌گوییم.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- the ai layer */}
      {/* The product is AI-core, but the home page never said so. This section
          says it once, honestly: the price is code, the model only speaks — and
          everything is transparent, so the traveller (or an investor) can check. */}
      <section id="ai" className="cv-auto relative mx-auto max-w-7xl px-5 py-12" data-reveal="">
        <div className="glass panel-edge overflow-hidden p-6 sm:p-10">
          <span className="chip w-fit"><Sparkles className="h-3.5 w-3.5" /> هوش سفرینو</span>
          <h2 className="section-title mt-4">
            هوش مصنوعی‌ای که <span className="gradient-text">دربارهٔ پول دروغ نمی‌گوید</span>
          </h2>
          <p className="mt-4 max-w-2xl text-xs leading-7 text-slate-400">
            قیمت و موجودی را همیشه <b className="text-slate-200">کد</b> از منبع رسمی می‌خواند؛ مدل زبانی فقط انتخاب می‌کند و جمله می‌نویسد.
            هر عددی که در داده نباشد، پیش از نمایش رد می‌شود — نه «شاید»، نه تخمین بی‌برچسب.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Sparkles, title: "هر کار، سرِ خودش", desc: "ارزان‌ترین مدلی که آن کار را درست انجام می‌دهد — با زنجیرهٔ فالبک." },
              { icon: ShieldCheck, title: "سدّ عدد و نام", desc: "عدد یا نامی که در دادهٔ واقعی نیست، پیش از نمایش رد می‌شود." },
              { icon: Wallet, title: "هزینهٔ سقف‌دار", desc: "سقف سخت هزینه در کد؛ و امکان آوردن کلید شخصی (BYOK) تا هزینه روی شما نیفتد." },
              { icon: BadgeCheck, title: "شفافیت کامل", desc: "در صفحهٔ وضعیت می‌بینید هر بخش با کدام مدل، چرا، و با چه هزینه‌ای." },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} data-reveal="" className="glass-soft group p-4 transition hover:border-cyan-300/30">
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-gradient-to-br from-cyan-400/20 to-teal-500/10 text-cyan-200 transition group-hover:scale-105">
                    <Icon className="h-4 w-4" />
                  </span>
                  <b className="mt-2.5 block text-[12.5px] font-bold text-white">{item.title}</b>
                  <p className="mt-1 text-[10.5px] leading-6 text-slate-400">{item.desc}</p>
                </div>
              );
            })}
          </div>

          <a
            href="/status"
            className="mt-6 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-400/[0.07] px-4 py-2 text-[11px] font-extrabold text-cyan-100 transition hover:gap-2.5 hover:bg-cyan-400/15"
          >
            هر بخش با کدام مدل و چرا <ArrowLeft className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>

      {/* -------------------------------------------------------- reviews */}
      <section id="reviews" className="cv-auto relative mx-auto max-w-7xl px-5 py-12">
        <InViewMount fallback={<div className="shimmer h-56 rounded-3xl" />}>
          <HomeReviews />
        </InViewMount>
      </section>

      {/* ------------------------------------------------------------ faq */}
      <section id="faq" className="cv-auto relative mx-auto max-w-4xl px-5 py-16">
        <div className="mx-auto max-w-2xl text-center">
          <span className="chip">سؤالات متداول</span>
          <h2 className="section-title mt-4">پاسخ سریع به ابهام‌ها</h2>
        </div>

        <div className="mt-10 space-y-3">
          {FAQ.map((item, index) => {
            const isOpen = openFaq === index;
            return (
              <div key={item.q} className="glass overflow-hidden">
                <button
                  onClick={() => setOpenFaq(isOpen ? -1 : index)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-right"
                >
                  <b className="text-[12.5px] font-bold text-white sm:text-sm">{item.q}</b>
                  <span className={"grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-cyan-300 transition " + (isOpen ? "rotate-45" : "")}>
                    +
                  </span>
                </button>
                {/* The answer stays in the DOM — a search engine and a browser's
                    own «find in page» both see it — and the open/close motion is
                    a CSS grid row, not a JavaScript animation library. */}
                <div
                  aria-hidden={!isOpen}
                  className={
                    "grid transition-all duration-300 ease-out " +
                    (isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")
                  }
                >
                  <p className="overflow-hidden px-5 text-[11px] leading-7 text-slate-400">
                    <span className="block pb-4">{item.a}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* No second «شروع برنامه‌ریزی» block: the page already asked once, at the
          top, and the traveller who read this far is heading for the footer. */}

      <footer className="border-t border-white/5 bg-night-950/60">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400 to-teal-600 text-slate-950">
                <Compass className="h-4 w-4" strokeWidth={2.6} />
              </span>
              <b className="text-base font-black text-white">سفرینو</b>
            </div>
            <p className="mt-4 text-[10.5px] leading-6 text-slate-500">
              برنامه‌ریز سفر ایران: انتخاب شهر، مسیر و هزینهٔ واقعی، بلیت، اقامتگاه و دفترچهٔ سفر — در یک‌جا.
            </p>
          </div>

          {[
            {
              title: "سفر",
              items: [
                { label: "شروع برنامه‌ریزی", href: "/start" },
                { label: "مبدأ و مقصد", href: "/start/cities" },
                { label: "پیشنهاد مقصد", href: "/quiz" },
                { label: "کشف مقصدها", href: "/discover" },
              ],
            },
            {
              title: "ابزارها",
              items: [
                { label: "حمل‌ونقل", href: "/transport" },
                { label: "اقامتگاه", href: "/accommodation" },
                { label: "برنامهٔ روزبه‌روز", href: "/itinerary" },
                { label: "تقسیم بودجه", href: "/plan" },
              ],
            },
            {
              title: "دربارهٔ سفرینو",
              items: [
                { label: "چرا سفرینو", href: "#why" },
                { label: "هوش سفرینو", href: "#ai" },
                { label: "نظرات مسافران", href: "#reviews" },
                { label: "پرسش‌های متداول", href: "#faq" },
                { label: "پیشنهادهای ویژه", href: "#deals" },
              ],
            },
          ].map((column) => (
            <div key={column.title}>
              <b className="text-[12.5px] font-bold text-white">{column.title}</b>
              <ul className="mt-3.5 space-y-2">
                {column.items.map((item) => (
                  <li key={item.label}>
                    <a
                      className="flex min-h-[28px] items-center text-[11px] text-slate-400 transition hover:text-cyan-300"
                      href={item.href}
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-white/5 px-5 py-4" aria-label="پانوشت سفرینو" role="contentinfo">
          <p className="mx-auto max-w-7xl text-center text-[10px] leading-6 text-slate-600">
            © سفرینو — قیمت‌ها و موجودی‌ها از منابع رسمی ارائه‌دهندگان خوانده می‌شوند و رزرو در سایت همان ارائه‌دهنده انجام می‌شود.
            {" · "}
            <a
              href="/status"
              className="inline-flex min-h-[24px] items-center align-middle font-bold text-slate-400 underline decoration-dotted underline-offset-4 transition hover:text-cyan-300"
            >
              وضعیت و تازگی داده‌ها
            </a>
          </p>
        </div>
      </footer>
    </main>
  );
}
