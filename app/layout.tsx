import type { Metadata, Viewport } from "next";
import { siteUrl } from "@/lib/site";
import type { ReactNode } from "react";
import { TravelProvider } from "./context/TravelContext";
import ServiceWorkerRegistrar from "@/components/ServiceWorkerRegistrar";
import TripCompanion from "@/components/visual/LazyCompanion";
import TripStatus from "@/components/TripStatus";
import InsideNavigationWatcher from "@/components/InsideNavigationWatcher";
import Reveal from "@/components/visual/Reveal";
import ScrollProgress from "@/components/visual/ScrollProgress";
import RouteCurtain from "@/components/visual/RouteCurtain";
import "./globals.css";

export const metadata: Metadata = {
  // Everything below is relative to this address, so moving to the real domain
  // is one setting (NEXT_PUBLIC_SITE_URL) and nothing else changes.
  metadataBase: new URL(siteUrl()),
  title: {
    default: "سفرینو | همسفر هوشمند سفرهای ایرانی",
    template: "%s | سفرینو",
  },
  // The description must describe the product that exists. The site does not sell
  // tickets or tours and takes no payment — it plans the trip and sends the
  // traveller to the provider's own page. Saying «رزرو پرواز و تور» here contradicted
  // the FAQ on the very same site.
  description:
    "سفرینو برنامه‌ریز سفر ایران است: شهر و تاریخ را می‌گویی، مسیر و فاصلهٔ واقعی، بلیت از منابع رسمی، اقامتگاه از چند منبع و هزینهٔ کل سفر را یک‌جا می‌بینی — بدون ثبت‌نام و بدون پرداخت در سفرینو.",
  keywords: [
    "سفرینو",
    "برنامه‌ریز سفر ایران",
    "برنامه سفر",
    "بلیت قطار",
    "بلیت هواپیما",
    "اقامتگاه و هتل",
    "هزینه سفر با ماشین شخصی",
    "سفر ارزان در ایران",
  ],
  authors: [{ name: "تیم سفرینو" }],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    url: "/",
    title: "سفرینو | همسفر هوشمند سفرهای ایرانی",
    description: "برنامهٔ کامل سفر در ایران: مسیر و فاصلهٔ واقعی، بلیت، اقامتگاه، بودجهٔ شفاف و دفترچهٔ سفر — بدون ثبت‌نام.",
    type: "website",
    locale: "fa_IR",
    siteName: "سفرینو",
    // A shared link used to arrive as a bare text card; this is the picture that
    // now travels with it (1200×630, the size every messenger expects).
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "سفرینو — همسفر هوشمند سفرهای ایرانی" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "سفرینو | همسفر هوشمند سفرهای ایرانی",
    description: "برنامهٔ کامل سفر در ایران: مسیر و فاصلهٔ واقعی، بلیت، اقامتگاه، بودجهٔ شفاف و دفترچهٔ سفر — بدون ثبت‌نام.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#eef5ff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl" data-theme="light" suppressHydrationWarning>
      <head>
        {/* The theme is applied before the first paint, so the page never
            flashes the wrong colours on a slow connection. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('safarino-theme');document.documentElement.dataset.theme=(t==='dark'?'dark':'light');}catch(e){}",
          }}
        />
        {/* The font is served by Safarino itself: no third-party font server, so
            Persian text is identical everywhere and never blocked inside Iran. */}
        <link
          rel="preload"
          href="/fonts/Vazirmatn-Variable.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-screen bg-[color:var(--page-bg)] text-slate-800 antialiased">
        {/* If the script never runs, nothing stays invisible. */}
        <noscript>
          <style>{`[data-reveal]{opacity:1 !important;transform:none !important}`}</style>
        </noscript>
        <ServiceWorkerRegistrar />
        <ScrollProgress />
        {/* The brand answers every page change: a road that runs, then withdraws. */}
        <RouteCurtain />
        <Reveal />
        {/*
          A keyboard or screen-reader traveller lands on the header links first on
          every one of the fifteen pages. This link is invisible until it is
          focused, and jumps straight past the chrome to the page itself.
        */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:right-3 focus:top-3 focus:z-[100] focus:rounded-xl focus:bg-cyan-400 focus:px-4 focus:py-2 focus:text-sm focus:font-black focus:text-slate-950"
        >
          رفتن به محتوای اصلی
        </a>
        <TravelProvider>
          {/* Distinguishes «رفرش» from «رفتن به صفحهٔ دیگر» — one place, one listener. */}
          <InsideNavigationWatcher />
          {/* «کجای سفری؟» — one bar, on every phase, built from the shared trip. */}
          <TripStatus />
          {children}
          {/* The orb lives outside every page, so it follows the traveller everywhere. */}
          <TripCompanion />
        </TravelProvider>
      </body>
    </html>
  );
}
