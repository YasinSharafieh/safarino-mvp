"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { clearAiKeyFromBrowser, readAiKeyFromBrowser, saveAiKeyToBrowser } from "@/lib/ai-key";

/**
 * «کلید هوش مصنوعی خودت» — BYOK, from the traveller's side.
 *
 * The site works without this. When a traveller pastes their own OpenRouter key,
 * the AI routes of this browser answer with *their* key, so the cost does not
 * fall on the site's owner. The key is written into a first-party cookie on this
 * domain only (`lib/ai-key.ts`), read at request time on the server, and never
 * shown again after saving.
 */
export default function AiKeySettings() {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState<"idle" | "saved" | "cleared">("idle");

  useEffect(() => {
    setSaved(Boolean(readAiKeyFromBrowser()));
    setReady(true);
  }, []);

  const save = () => {
    const key = value.trim();
    saveAiKeyToBrowser(key);
    setSaved(Boolean(key));
    setValue("");
    setNote(key ? "saved" : "cleared");
  };

  const clear = () => {
    clearAiKeyFromBrowser();
    setValue("");
    setSaved(false);
    setNote("cleared");
  };

  return (
    <div className="glass-soft p-4" dir="rtl">
      <b className="flex items-center gap-1.5 text-[11.5px] font-black text-white">
        <KeyRound className="h-4 w-4 text-cyan-300" />
        کلید هوش مصنوعی خودت (اختیاری)
      </b>
      <p className="mt-2 text-[10px] leading-6 text-slate-400">
        سفرینو بدون این کلید هم کامل کار می‌کند؛ همهٔ قیمت‌ها را کد می‌خواند و هوش مصنوعی فقط لحن و انتخاب را بهتر می‌کند. اگر کلید
        OpenRouter خودت را بگذاری، درخواست‌های همین مرورگر با کلید تو جواب می‌گیرند و هزینه‌شان روی تو می‌افتد، نه روی صاحب سایت.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold ${
            saved ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-100" : "border-white/10 bg-white/[0.04] text-slate-400"
          }`}
        >
          {saved ? <Check className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
          {ready ? (saved ? "کلید تو ثبت شده — هزینه روی تو" : "بدون کلید تو — هزینه روی سایت") : "در حال خواندن…"}
        </span>
        {note === "saved" ? <span className="text-[10.5px] text-emerald-200">کلید ذخیره شد.</span> : null}
        {note === "cleared" ? <span className="text-[10.5px] text-slate-400">کلید پاک شد.</span> : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="password"
          value={value}
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-or-v1-..."
          onChange={(event) => setValue(event.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-left text-[11px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-400/50"
        />
        <button type="button" onClick={save} className="btn-primary !px-4 !py-2 text-[11px]" disabled={!ready}>
          ذخیره
        </button>
        <button type="button" onClick={clear} className="btn-ghost !px-3 !py-2 text-[11px]" disabled={!ready || (!saved && !value)}>
          <Trash2 className="h-3.5 w-3.5" />
          پاک کردن
        </button>
      </div>

      <p className="mt-2 text-[10.5px] leading-5 text-slate-500">
        کلید فقط داخل مرورگر خودت می‌ماند (کوکی روی همین دامنه) و روی سرور ذخیره نمی‌شود. هر وقت خواستی از همین‌جا پاکش کن.
      </p>
    </div>
  );
}
