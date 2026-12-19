"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  Bus,
  CalendarRange,
  Car,
  ChevronDown,
  Compass,
  FileDown,
  MapPin,
  Plane,
  Route,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Wallet,
} from "lucide-react";
import SnapshotKeeper from "@/components/SnapshotKeeper";
import SiteHeader from "@/components/SiteHeader";
import ResumeTripPrompt from "@/components/ResumeTripPrompt";
import BrandMark from "@/components/BrandMark";
import InViewMount from "@/components/visual/InViewMount";
import SiteFooter from "@/components/SiteFooter";
import { SOURCE_LIST } from "@/components/SourceLogo";
import SourceLogo from "@/components/SourceLogo";
import { JOURNEY_STEPS, SITE_FACTS, homeStats } from "@/lib/site-facts";

/**
 * The front page.
 *
 * It asks one question («کجا، کِی؟») and answers what people actually come for:
 * a live price, in pictures, in as few words as possible. Everything that used
 * to sit above the fold — three paragraphs of explanation, a second decision,
 * a source list in the middle of the hero — is now either a single line or a
 * section that only appears where it is needed. No link was removed; the footer
 * carries the ones that used to live in the middle of the page.
 */

const HomeDeals = dynamic(() => import("@/components/HomeDeals"), {
  ssr: false,
  loading: () => <div className="shimmer h-64 rounded-3xl" />,
});
const HomeReviews = dynamic(() => import("@/components/HomeReviews"), {
  ssr: false,
  loading: () => <div className="shimmer h-56 rounded-3xl" />,
});

const STATS = homeStats();

const POPULAR = [
  { city: "مشهد", note: "حرم و بازار", photo: "/scenes/bazaar-light.jpg", tag: "زیارتی" },
  { city: "اصفهان", note: "نقش جهان", photo: "/scenes/stay-courtyard.jpg", tag: "تاریخی" },
  { city: "شیراز", note: "حافظیه", photo: "/scenes/road-dusk.jpg", tag: "شاعرانه" },
  { city: "کیش", note: "ساحل و خرید", photo: "/scenes/hero-night-train.jpg", tag: "ساحلی" },
];

const MODES = [
  { label: "قطار", href: "/transport", icon: TrainFront, note: "ساعت و کوپه", photo: "/scenes/hero-night-train.jpg" },
  { label: "هواپیما", href: "/transport", icon: Plane, note: "نرخ و ظرفیت", photo: "/scenes/road-dusk.jpg" },
  { label: "اتوبوس", href: "/transport", icon: Bus, note: "شرکت و صندلی", photo: "/scenes/bazaar-light.jpg" },
  { label: "ماشین خودت", href: "/start/cities?mode=car", icon: Car, note: "سوخت و عوارض", photo: "/scenes/stay-courtyard.jpg" },
];

const WHY_US = [
  { title: "بدون ثبت‌نام", desc: "انتخاب‌ها در مرورگر ذخیره می‌شوند؛ جست‌وجو به سرور ارسال می‌شود.", icon: ShieldCheck },
  { title: "هر عدد با منبع", desc: "قیمت‌ها و برآوردها پیش از خرید باید دوباره بررسی شوند.", icon: BadgeCheck },
  { title: "خرید در سایت اصلی", desc: "سفرینو پول نمی‌گیرد.", icon: Wallet },
  { title: "همه‌چیز داخل ایران", desc: "شهر، مسیر، اقامتگاه و پیشنهاد.", icon: MapPin },
];

const FAQ = [
  {
    q: "برای استفاده باید ثبت‌نام کنم؟",
    a: "برای شروع حساب کاربری لازم نیست. انتخاب‌ها در مرورگر ذخیره می‌شوند؛ اطلاعات لازم برای جست‌وجو به سرور و ارائه‌دهندگان مرتبط فرستاده می‌شود.",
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

const SERVICES = [
  { title: "بلیت", desc: "قطار، هواپیما، اتوبوس", icon: TrainFront, href: "/transport" },
  { title: "اقامتگاه", desc: "هتل و خانهٔ سنتی", icon: Building2, href: "/accommodation" },
  { title: "برنامهٔ روزها", desc: "جاذبه با فاصله", icon: CalendarRange, href: "/itinerary" },
  { title: "بودجه", desc: "تقسیم شفاف خرج", icon: Wallet, href: "/plan" },
  { title: "دفترچه", desc: "PDF و لینک", icon: FileDown, href: "/itinerary" },
  { title: "کشف مقصد", desc: "بر اساس سلیقه", icon: Compass, href: "/discover" },
];

export default function HomePage() {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <main id="main" className="relative">
      <SnapshotKeeper />

      {/* The same bar as every other page — here it floats on the photograph,
          which is why it is the first element and the hero sits beneath it. */}
      <SiteHeader />

      {/* ============================================================ hero */}
      <section className="on-media relative overflow-hidden">
        {/* The photograph carries the mood; the gradient keeps white type legible. */}
        <div aria-hidden className="absolute inset-0 -z-10">
          <picture>
            <source media="(max-width: 640px)" srcSet="/scenes/hero-night-train-sm.jpg" />
            <img
              src="/scenes/hero-night-train.jpg"
              alt=""
              fetchPriority="high"
              decoding="async"
              width={1600}
              height={900}
              className="h-full w-full object-cover object-[50%_42%]"
            />
          </picture>
          <div className="absolute inset-0 bg-gradient-to-t from-[#04101f]/95 via-[#062a5c]/80 to-[#0b4fb3]/65" />
        </div>

        <div className="mx-auto max-w-6xl px-5 pb-10 pt-8 sm:pb-14 sm:pt-12">
          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="text-center lg:text-right">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[10.5px] font-black text-white backdrop-blur">
                <Sparkles className="h-3.5 w-3.5" />
                برنامه‌ریز سفر ایران · بدون ثبت‌نام
              </span>

              <h1 className="mt-4 text-[2rem] font-black leading-[1.25] tracking-tight text-white drop-shadow-[0_8px_28px_rgba(4,16,31,0.75)] sm:text-5xl">
                سفرت را از همین‌جا
                <br className="hidden sm:block" />
                <span className="text-teal-600"> روی جاده بگذار</span>
              </h1>

              <p className="mx-auto mt-3 max-w-lg text-[13px] leading-7 text-white/85 sm:text-[15px] lg:mx-0">
                مسیر، بلیت و اقامت را بررسی کن و هزینه‌های احتمالی سفرت را یک‌جا ببین.
              </p>

              {/*
                One door, not a form that asks nothing.

                «کجا می‌روی؟» and «کِی؟» looked like two questions and were two
                links to the same page — a traveller who tapped either one landed
                on the same picker and had to start over. The front page now asks
                the only question it can answer on its own — «برنامه‌ریزی سفر» —
                and it opens the first real step, where destination, dates, party
                and budget are actually chosen.
              */}
              <div className="paper mt-6 rounded-3xl bg-white p-2 shadow-[0_30px_70px_-30px_rgba(4,16,31,0.9)]">
                <Link
                  href="/start"
                  className="group flex items-center gap-3 rounded-[1.15rem] bg-gradient-to-l from-[var(--brand)] via-[var(--brand-bright)] to-[#2b8bf6] px-4 py-3.5 text-white shadow-[0_14px_30px_-16px_rgba(11,79,179,0.9)] transition hover:brightness-110 sm:px-5"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
                    <Route className="h-5 w-5" strokeWidth={2.2} />
                  </span>
                  <span className="min-w-0 flex-1 text-right">
                    <b className="block text-[15px] font-black leading-6">برنامه‌ریزی سفر</b>
                    <small className="mt-0.5 block truncate text-[10.5px] font-bold text-white/85">
                      مقصد، تاریخ، نفرات و بودجه — در سه گام
                    </small>
                  </span>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[var(--brand)] transition group-hover:-translate-x-1">
                    <ArrowLeft className="h-4 w-4" strokeWidth={2.6} />
                  </span>
                </Link>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1.5 pb-0.5 pt-1">
                  <span className="text-[10px] font-bold text-slate-500">پرجستجو:</span>
                  {["مشهد", "اصفهان", "شیراز", "تبریز", "کیش"].map((city) => (
                    <Link
                      key={city}
                      href={`/start/cities?to=${encodeURIComponent(city)}`}
                      className="rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-700 transition hover:bg-cyan-100 hover:text-cyan-800"
                    >
                      {city}
                    </Link>
                  ))}
                  <Link href="/discover" className="ms-auto inline-flex items-center gap-1 text-[10.5px] font-black text-cyan-700 hover:gap-1.5">
                    نمی‌دانم کجا
                    <ArrowLeft className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              <Link href="/start/cities?mode=car" className="mt-3 inline-flex items-center gap-2 rounded-2xl border border-white/40 bg-white/10 px-4 py-3 text-sm font-bold text-white transition hover:bg-white/20">
                <Car className="h-4 w-4" /> برنامه‌ریزی سفر با خودروی شخصی <ArrowLeft className="h-4 w-4" />
              </Link>
              <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[10.5px] font-bold text-white/80 lg:justify-start">
                <li className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> بدون ثبت‌نام</li>
                <li className="flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 text-cyan-700" /> هر عدد با منبع</li>
                <li className="flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5 text-teal-600" /> پرداخت دست ما نیست</li>
              </ul>
            </div>

            {/*
              The mark, standing on the photograph — no white frame.

              A white card around a blue mark, on a blue page, read as a sticker
              someone forgot to remove. Here the mark sits on the photo itself,
              inside a hairline of light, with the flight path of the paper plane
              drawn as the line that connects the two halves of the hero: the
              road (left) and the question (right).
            */}
            <div className="relative hidden items-center justify-center lg:flex">
              {/* the halo: the mark is lit, not boxed */}
              <span
                aria-hidden
                className="absolute h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.28),transparent_68%)] blur-xl"
              />
              {/* the flight path, drawn from the plane's nose towards the search */}
              <svg
                aria-hidden
                viewBox="0 0 240 120"
                className="pointer-events-none absolute -right-6 top-1/2 h-24 w-52 -translate-y-1/2 text-white/45"
                fill="none"
              >
                <path d="M4 96 C 60 78, 96 44, 232 16" stroke="currentColor" strokeWidth="1.6" strokeDasharray="7 9" strokeLinecap="round" />
                <circle cx="4" cy="96" r="3.2" fill="#ff6b18" />
              </svg>
              <div className="relative">
                <BrandMark size={232} priority className="drop-shadow-[0_22px_40px_rgba(4,16,31,0.55)]" />
                <b className="mt-1 block text-center text-[17px] font-black text-white drop-shadow-[0_4px_18px_rgba(4,16,31,0.7)]">
                  سفری<span className="text-turquoise-400">نو</span>
                </b>
                <small className="mt-1 block text-center text-[9px] font-bold tracking-[0.34em] text-white/70">
                  PLAN · GO · EXPERIENCE
                </small>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <ResumeTripPrompt />
          </div>
        </div>
      </section>

      {/* ====================================================== four numbers */}
      <section className="relative z-10 mx-auto -mt-6 max-w-5xl px-5">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-900/[0.06] bg-white px-3 py-3 text-center shadow-card">
              <b className="block text-xl font-black text-cyan-700 tnum">{stat.value}</b>
              <span className="mt-0.5 block text-[10px] font-medium leading-5 text-slate-500">{stat.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ======================================================== 5 steps */}
      <section className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-black text-slate-900 sm:text-2xl">پنج قدم تا سفر</h2>
            <p className="mt-1 text-[11.5px] text-slate-500">هر قدم را می‌شود جدا رفت؛ بقیه خودشان هماهنگ می‌شوند.</p>
          </div>
          <Link href="/start" className="hidden items-center gap-1 text-[11.5px] font-black text-cyan-700 hover:gap-2 sm:inline-flex">
            از قدم اول
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        </div>

        <ol className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {JOURNEY_STEPS.map((step) => (
            <li key={step.number}>
              <Link
                href={step.href}
                className="group flex h-full flex-col rounded-2xl border border-slate-900/[0.07] bg-white p-3.5 transition hover:-translate-y-1 hover:border-cyan-500/40 hover:shadow-glow"
              >
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-cyan-600 to-sky-500 text-[12px] font-black text-white">
                  {step.number}
                </span>
                <b className="mt-2 block text-[12.5px] font-black text-slate-900 group-hover:text-cyan-700">{step.label}</b>
                <span className="mt-0.5 block text-[10px] leading-5 text-slate-500">{step.promise}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-6" aria-label="چشم‌انداز سفر جاده‌ای">
        <div className="rounded-3xl border border-cyan-200 bg-cyan-50 p-5 sm:p-7">
          <p className="text-xs font-bold text-cyan-800">گام بعدی سفرینو · در مرحلهٔ برنامه‌ریزی</p>
          <h2 className="mt-2 text-xl font-black text-slate-900">کشف بهتر مقصدهای سفر جاده‌ای</h2>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-700">در نسخهٔ فعلی می‌توان هزینه‌های خودرو را برآورد کرد. در ادامه قصد داریم نیاز مسافران را بررسی کنیم و اطلاعات مقصدها و مسیرها را با کمک منابع و افراد محلی، مرحله‌به‌مرحله اعتبارسنجی کنیم.</p>
          <p className="mt-2 text-xs leading-6 text-slate-600">دادهٔ اختصاصی مقصدها و شبکهٔ همکاری محلی هنوز در حال ساخت نیستند؛ این بخش چشم‌انداز آینده را توضیح می‌دهد، نه خدمت آماده.</p>
        </div>
      </section>

      {/* ================================================ destinations, in pictures */}
      <section className="mx-auto max-w-6xl px-5 py-6">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-[19px] font-black text-slate-900 sm:text-2xl">
            پرطرفدارترین‌ها
          </h2>
          <Link href="/discover" className="inline-flex items-center gap-1 text-[11.5px] font-black text-cyan-700 hover:gap-2">
            همهٔ {SITE_FACTS.citiesLabel} شهر
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {POPULAR.map((city) => (
            <Link
              key={city.city}
              href={`/start/cities?to=${encodeURIComponent(city.city)}`}
              className="scene grain group block min-h-[9.5rem] rounded-2xl border border-slate-900/10 sm:min-h-[11.5rem]"
            >
              <img src={city.photo} alt="" loading="lazy" decoding="async" width={800} height={600} />
              <div className="relative z-[2] flex h-full min-h-[9.5rem] flex-col justify-end p-3.5 sm:min-h-[11.5rem]">
                <span className="w-fit rounded-full bg-[#04101f]/70 px-2 py-0.5 text-[9px] font-black text-white ring-1 ring-white/25 backdrop-blur">
                  {city.tag}
                </span>
                <b className="mt-1.5 text-lg font-black text-white">{city.city}</b>
                <span className="text-[10.5px] text-white/80">{city.note}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ============================================================ modes */}
      <section className="mx-auto max-w-6xl px-5 py-6">
        <h2 className="text-[19px] font-black text-slate-900 sm:text-2xl">با چی می‌روی؟</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {MODES.map((mode) => {
            const Icon = mode.icon;
            return (
              <Link
                key={mode.label}
                href={mode.href}
                className="group relative flex min-h-[6.5rem] items-end overflow-hidden rounded-2xl border border-slate-900/10 p-3 transition hover:-translate-y-1 hover:shadow-glow"
              >
                <img
                  src={mode.photo}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  width={600}
                  height={300}
                  className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105"
                />
                <span className="absolute inset-0 bg-gradient-to-t from-[#04101f]/95 via-[#04101f]/70 to-[#04101f]/15" />
                <span className="on-media relative flex items-center gap-2">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 backdrop-blur">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
                  </span>
                  <span className="min-w-0">
                    <b className="block text-[12.5px] font-black text-white">{mode.label}</b>
                    <span className="block truncate text-[10px] text-white/80">{mode.note}</span>
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* =========================================================== deals */}
      <section id="deals" className="cv-auto mx-auto max-w-6xl px-5 py-6">
        <InViewMount fallback={<div className="shimmer h-72 rounded-3xl" />}>
          <HomeDeals />
        </InViewMount>
      </section>

      {/* ====================================================== services row */}
      <section className="cv-auto mx-auto max-w-6xl px-5 py-6">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {SERVICES.map((service) => {
            const Icon = service.icon;
            return (
              <Link
                key={service.title}
                href={service.href}
                className="group flex flex-col items-center gap-1.5 rounded-2xl border border-slate-900/[0.06] bg-white px-2 py-4 text-center transition hover:-translate-y-1 hover:border-cyan-500/30 hover:shadow-card"
              >
                <Icon className="h-5 w-5 text-cyan-600 transition group-hover:scale-110" strokeWidth={2.2} />
                <b className="text-[11.5px] font-black text-slate-900">{service.title}</b>
                <span className="text-[9.5px] leading-4 text-slate-500">{service.desc}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ======================================== a photograph with a purpose */}
      <section className="mx-auto max-w-6xl px-5 py-6">
        <Link href="/discover" className="scene grain group block min-h-[13rem] rounded-3xl border border-slate-900/10 sm:min-h-[16rem]">
          <picture>
            <source media="(max-width: 640px)" srcSet="/scenes/stay-courtyard-sm.jpg" />
            <img src="/scenes/stay-courtyard.jpg" alt="حیاط یک اقامتگاه سنتی ایران در غروب" loading="lazy" decoding="async" width={1600} height={900} />
          </picture>
          <div className="relative z-[2] flex h-full min-h-[13rem] flex-col justify-end p-5 sm:min-h-[16rem] sm:p-8">
            <h2 className="max-w-lg text-xl font-black leading-tight text-white sm:text-3xl">
              نمی‌دانی کجا؟ با سلیقه‌ات انتخابش کن
            </h2>
            <p className="mt-1.5 max-w-md text-[11px] text-white/85 sm:text-[13px]">
              {SITE_FACTS.citiesLabel} شهر، هر کدام با هزینه و حال‌وهوای خودش.
            </p>
            <span className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-black text-cyan-800 transition group-hover:gap-2.5">
              کشف مقصد
              <ArrowLeft className="h-3.5 w-3.5" />
            </span>
          </div>
        </Link>
      </section>

      {/* ============================================================ trust */}
      <section id="why" className="cv-auto mx-auto max-w-6xl px-5 py-6">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {WHY_US.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-2xl border border-slate-900/[0.06] bg-white p-4">
                <Icon className="h-5 w-5 text-teal-600" strokeWidth={2.2} />
                <b className="mt-2 block text-[12px] font-black text-slate-900">{item.title}</b>
                <span className="mt-0.5 block text-[10.5px] leading-5 text-slate-500">{item.desc}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* ========================================================= sources */}
      <section id="sources" className="cv-auto mx-auto max-w-6xl px-5 py-8">
        <div className="rounded-3xl border border-slate-900/[0.06] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-[13px] font-black text-slate-900">قیمت‌ها از این منابع خوانده می‌شود</b>
            <Link href="/status" className="inline-flex items-center gap-1 text-[11px] font-black text-cyan-700 hover:gap-2">
              تازگی داده‌ها
              <ArrowLeft className="h-3 w-3" />
            </Link>
          </div>
          <ul className="mt-3 flex flex-wrap items-center gap-1.5">
            {SOURCE_LIST.map((source) => (
              <li key={source.id} className="flex items-center gap-1.5 rounded-xl border border-slate-900/[0.07] bg-slate-50 px-2.5 py-1.5">
                <SourceLogo id={source.id} size={16} />
                <span className="text-[10.5px] font-bold text-slate-700">{source.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ========================================================= reviews */}
      <section id="reviews" className="cv-auto mx-auto max-w-6xl px-5 py-6">
        <InViewMount fallback={<div className="shimmer h-56 rounded-3xl" />}>
          <HomeReviews />
        </InViewMount>
      </section>

      {/* ============================================================= faq */}
      <section id="faq" className="cv-auto mx-auto max-w-3xl px-5 py-8">
        <h2 className="text-center text-[19px] font-black text-slate-900 sm:text-2xl">پرسش‌های کوتاه</h2>
        <div className="mt-4 space-y-2">
          {FAQ.map((item, index) => {
            const isOpen = openFaq === index;
            return (
              <div key={item.q} className="overflow-hidden rounded-2xl border border-slate-900/[0.07] bg-white">
                <button
                  onClick={() => setOpenFaq(isOpen ? -1 : index)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right"
                >
                  <b className="text-[12px] font-black text-slate-900 sm:text-[13px]">{item.q}</b>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-cyan-600 transition ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </button>
                <div
                  aria-hidden={!isOpen}
                  className={"grid transition-all duration-300 ease-out " + (isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
                >
                  <p className="overflow-hidden px-4 text-[11px] leading-6 text-slate-600">
                    <span className="block pb-3.5">{item.a}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
