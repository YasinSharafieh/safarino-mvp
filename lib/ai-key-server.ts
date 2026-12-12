/**
 * خواندنِ کلید روی سرور.
 *
 * `askJson` و دروازهٔ مسیرهای AI از اینجا می‌پرسند «کلید کدام است؟». کلید خودِ
 * مسافر از یک کوکی می‌آید (که مرورگرِ خودش ست کرده)، پس سرور هیچ‌گاه کلیدی را
 * برای کسی ذخیره نمی‌کند — فقط همان لحظه از درخواست می‌خواند.
 *
 * بیرون از بافتِ یک درخواست (مثلاً در یک اسکریپت) `cookies()` می‌اندازد؛ ما
 * آن را می‌گیریم و «کلیدی نیست» برمی‌گردانیم تا سایت به پاسخ محلی بیفتد.
 */

import { cookies } from "next/headers";
import { USER_AI_KEY_COOKIE, cleanAiKey, pickAiKey } from "./ai-key";

/** کلید OpenRouter خودِ مسافر برای همین درخواست (یا رشتهٔ خالی). */
export function userAiKey(): string {
  try {
    const raw = cookies().get(USER_AI_KEY_COOKIE)?.value;
    if (!raw) return "";
    try {
      return cleanAiKey(decodeURIComponent(raw));
    } catch {
      return cleanAiKey(raw);
    }
  } catch {
    return "";
  }
}

/** کلید واقعیِ همین درخواست: کلید مسافر، وگرنه کلید سرور. */
export function resolveAiKey(): string {
  return pickAiKey(process.env.OPENROUTER_API_KEY, userAiKey());
}

/** آیا برای این درخواست اصلاً کلیدی هست که سایت بتواند با مدل حرف بزند؟ */
export function aiKeyConfigured(): boolean {
  return Boolean(resolveAiKey());
}

/** آیا این درخواست با کلید خودِ مسافر جواب می‌گیرد؟ (پس هزینهٔ صاحب پروژه صفر است) */
export function usingUserKey(): boolean {
  return Boolean(userAiKey());
}
