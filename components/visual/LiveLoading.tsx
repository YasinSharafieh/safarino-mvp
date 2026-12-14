"use client";

import BrandMark from "@/components/BrandMark";
import { BedDouble, MapPin, Route, Sparkles } from "lucide-react";

const scenes = {
  stay: { Icon: BedDouble, title: "دنبال جای خوب برای ماندن می‌گردیم", detail: "در حال خواندن اقامتگاه‌ها و قیمت‌ها از منابع زنده" },
  places: { Icon: MapPin, title: "گوشه‌های مقصد را کشف می‌کنیم", detail: "در حال خواندن جاذبه‌ها از منابع عمومی" },
  deals: { Icon: Route, title: "داریم مسیرهای سفر را کنار هم می‌چینیم", detail: "در حال بررسی بلیت و اقامت از منابع زنده" },
  analysis: { Icon: Sparkles, title: "سلیقه‌ات را می‌خوانیم", detail: "پاسخ‌هایت را برای پیشنهاد مقصد بررسی می‌کنیم" },
} as const;

export default function LiveLoading({ scene = "places", className = "" }: { scene?: keyof typeof scenes; className?: string }) {
  const { Icon, title, detail } = scenes[scene];
  return (
    <div role="status" aria-live="polite" className={`relative overflow-hidden rounded-3xl border border-cyan-100 bg-gradient-to-br from-white via-sky-50 to-orange-50 px-5 py-6 text-center shadow-sm ${className}`}>
      <div className="relative mx-auto grid h-20 w-20 place-items-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full border border-dashed border-cyan-300 motion-safe:animate-spin [animation-duration:12s]" />
        <span className="absolute inset-2 rounded-full bg-cyan-100/70 motion-safe:animate-pulse" />
        <span className="relative grid h-12 w-12 place-items-center rounded-2xl bg-white shadow-md"><BrandMark size={36} /></span>
        <span className="absolute -right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-orange-100 text-orange-600"><Icon className="h-4 w-4" /></span>
      </div>
      <p className="mt-3 text-sm font-black text-slate-900">{title}</p>
      <p className="mt-1 text-xs leading-6 text-slate-600">{detail}…</p>
      <div aria-hidden="true" className="mx-auto mt-3 flex w-16 justify-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-cyan-500 motion-safe:animate-bounce" /><span className="h-1.5 w-1.5 rounded-full bg-sky-400 motion-safe:animate-bounce [animation-delay:150ms]" /><span className="h-1.5 w-1.5 rounded-full bg-orange-400 motion-safe:animate-bounce [animation-delay:300ms]" /></div>
    </div>
  );
}
