/**
 * «کلید خودت را بیاور» (BYOK).
 *
 * سفرینو می‌تواند با دو کلید کار کند: کلید سرورِ صاحب پروژه، یا کلید خودِ
 * مسافر. این فایل همان یک جایی است که نام کوکی و قاعدهٔ انتخاب کلید را می‌داند.
 *
 * اینجا هیچ import سمت‌سروری نیست تا هم مرورگر و هم سرور بتوانند از آن بخوانند؛
 * خواندنِ کوکی روی سرور در `lib/ai-key-server.ts` است.
 */

/** کوکی‌ای که کلید OpenRouter مسافر در آن نگه داشته می‌شود (روی دامنهٔ خودِ سایت). */
export const USER_AI_KEY_COOKIE = "safarino-openrouter-key";

/** یک کلید «واقعی» است اگر رشتهٔ غیرخالی و تمیزشده باشد. */
export function cleanAiKey(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * کدام کلید به این درخواست جواب می‌دهد؟ کلید خودِ مسافر همیشه برنده است؛
 * در غیر این صورت کلید سرور. تابع خالص است تا آزمون‌پذیر بماند.
 */
export function pickAiKey(envKey: string | undefined, userKey: string): string {
  const user = cleanAiKey(userKey);
  if (user) return user;
  return cleanAiKey(envKey);
}

/* ------------------------------------------------------------------ *
 * فقط مرورگر — این توابع روی سرور هیچ کاری نمی‌کنند.
 * ------------------------------------------------------------------ */

/** کلیدِ ذخیره‌شده در مرورگر همین مسافر (یا رشتهٔ خالی). */
export function readAiKeyFromBrowser(): string {
  if (typeof document === "undefined") return "";
  const prefix = `${USER_AI_KEY_COOKIE}=`;
  const row = document.cookie.split("; ").find((entry) => entry.startsWith(prefix));
  if (!row) return "";
  try {
    return cleanAiKey(decodeURIComponent(row.slice(prefix.length)));
  } catch {
    return cleanAiKey(row.slice(prefix.length));
  }
}

/** کلید مسافر را در مرورگر خودش ذخیره می‌کند. مقدار خالی = پاک کردن. */
export function saveAiKeyToBrowser(value: string): void {
  if (typeof document === "undefined") return;
  const key = cleanAiKey(value);
  if (!key) {
    clearAiKeyFromBrowser();
    return;
  }
  document.cookie = `${USER_AI_KEY_COOKIE}=${encodeURIComponent(key)}; path=/; max-age=31536000; SameSite=Lax`;
}

/** کلید مسافر را از مرورگر حذف می‌کند (سایت به کلید سرور/محلی برمی‌گردد). */
export function clearAiKeyFromBrowser(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${USER_AI_KEY_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}
