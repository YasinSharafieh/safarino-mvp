import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Compass, Sparkles } from "lucide-react";
import { DISCOVER_CITIES, DISCOVER_MOODS } from "@/lib/discover";
import { siteUrl } from "@/lib/site";
import DiscoverGrid from "@/components/DiscoverGrid";
import SceneBanner from "@/components/visual/SceneBanner";
import SiteHeader from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "کشف مقصدها",
  description:
    "شهرهای پیشنهادی سفرینو برای سفر در ایران: مشهد، اصفهان، شیراز، یزد، کیش، قشم و بیشتر — با جاذبه‌های واقعی، فصل مناسب و تعداد روز پیشنهادی.",
  alternates: { canonical: "/discover" },
  openGraph: {
    url: "/discover",
    title: "کشف مقصدها · سفرینو",
    description: "کجا برویم؟ شهرها را ببینید، جاذبه‌های واقعی‌شان را بخوانید و برنامهٔ سفر بسازید.",
    // بدون این، زیرشاخهٔ openGraph در Next کل تصویر و نشانی و نوعِ سطح ریشه را
    // دور می‌ریخت: لینکِ اشتراک‌گذاری همین صفحه بدون کارت تصویری می‌رفت.
    type: "website",
    locale: "fa_IR",
    siteName: "سفرینو",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "سفرینو — کشف مقصدهای ایران" }],
  },
};

/**
 * «کشف»: the public way in. Someone who does not know where to go picks a
 * city here, sees its real attractions, and turns that into a plan.
 * The page is static text (fast for everyone, readable by search engines);
 * the attractions themselves are fetched live on each city page.
 */
export default function DiscoverPage() {
  const regionCount = new Set(DISCOVER_CITIES.map((city) => city.province)).size;

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "شهرهای پیشنهادی سفرینو",
    numberOfItems: DISCOVER_CITIES.length,
    itemListElement: DISCOVER_CITIES.map((city, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: city.name,
      url: `${siteUrl()}/discover/${encodeURIComponent(city.name)}`,
    })),
  };

  return (
    <main id="main" dir="rtl" className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#e6f1ff_0%,#eef5ff_60%)]" />
        <div className="absolute inset-0 grid-lines opacity-60" />
        <div className="aurora">
          <span className="-top-24 right-[5%] h-96 w-96 animate-float bg-teal-500/25" />
          <span className="left-[2%] top-[32rem] h-80 w-80 animate-float bg-sky-500/20 [animation-delay:1.5s]" />
        </div>
      </div>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList) }} />

      <SiteHeader />

      {/* One photograph with the question on it — the page used to ask «کجا برویم؟»
          three times in three different sizes before a single city appeared. */}
      <div className="mx-auto mt-4 max-w-6xl px-4" data-reveal="">
        <SceneBanner
          scene="bazaar"
          eyebrow={<><Sparkles className="h-3.5 w-3.5" /> {new Intl.NumberFormat("fa-IR").format(DISCOVER_CITIES.length)} شهر پیشنهادی</>}
          title="کجا برویم؟"
          subtitle="دیدنی‌ها و هزینهٔ واقعی هر شهر — از ویکی‌پدیا، ویکی‌داده و نقشهٔ آزاد."
        />
      </div>

      <h1 className="sr-only">کشف مقصد — شهرهای ایران</h1>

      <DiscoverGrid
        cities={DISCOVER_CITIES.map((city) => ({
          name: city.name,
          province: city.province,
          tagline: city.tagline,
          moods: city.moods,
          bestSeason: city.bestSeason,
          suggestedDays: city.suggestedDays,
        }))}
        moods={DISCOVER_MOODS}
      />

      <section className="mx-auto mt-10 max-w-6xl">
        <div className="glass flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <b className="block text-sm font-black text-white">شهرتان را اینجا نمی‌بینید؟</b>
            <p className="mt-1 text-[10.5px] leading-6 text-slate-400">
              کوییز سفر یا جست‌وجوی مقصد، شهرهای بیشتری را پوشش می‌دهد و همان‌جا اقامتگاه و وسیلهٔ سفر انتخاب می‌شود.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/quiz" className="btn-primary !px-4 !py-2.5 text-[11px]">کوییز سفر</Link>
            <Link href="/plan" className="btn-ghost !px-4 !py-2.5 text-[11px]">برنامهٔ هوشمند</Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto mt-8 max-w-6xl pb-6 text-center text-[10.5px] leading-5 text-slate-500">
        اطلاعات فصل و تعداد روز، پیشنهاد سفرینو است؛ جاذبه‌ها، عکس‌ها و توضیح‌ها از منابع عمومی خوانده می‌شوند و ممکن است کامل نباشند.
      </footer>
    </main>
  );
}
