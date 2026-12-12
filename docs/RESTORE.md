# Rebuilding Safarino from GitHub alone

> Answer to «اگر کل پروژه پاک شد، میشود از گیت‌هاب دقیقاً همین را برگرداند؟»
> **بله** — و همین حالا یک بار از صفر آزمایش شد: کلون تازه، `npm ci`، `tsc` و
> `npm run check` هر دو سبز.

## نقطهٔ بازگشت

**تگ `restore-round55`** — همین یک نام، همه‌چیز را می‌آورد.

> چرا کامیت هش اینجا نوشته نشده؟ چون این فایل خودش بخشی از مخزن است: هر ویرایش
> در همین سند، هش کامیت را عوض می‌کند و عددِ نوشته‌شده یک قدم عقب می‌ماند.
> **تگ** این مشکل را ندارد — به یک کامیت قفل می‌شود و تکان نمی‌خورد. برای دیدن
> این‌که تگ الان به چه چیزی اشاره می‌کند:

```bash
git fetch --tags
git rev-parse restore-round55      # کامیت
git rev-parse restore-round55^{tree}   # درخت فایل‌ها
```

## بازسازی کامل (سه دستور)

```bash
git clone https://github.com/YasinSharafieh/safarino-mvp.git safarino
cd safarino
git checkout restore-round55
npm ci          # یا: npm install
npm run dev     # → http://localhost:3000
```

تمام. هیچ فایل دیگری لازم نیست: فونت فارسی، هشت تصویر صحنه‌ها، آیکون‌ها،
سرویس‌ورکر و همهٔ لوگوهای منابع داخل مخزن هستند (`public/`).

## چکِ سلامت — همین سه دستور

```bash
./node_modules/.bin/tsc --noEmit    # بی‌صدا = سالم
npm run check                       # ۱۹/۱۹ در ~۲۵ ثانیه
npm run build                       # «Compiled successfully»
```

## اگر فقط می‌خواهی ببینی مخزن واقعاً همین است

```bash
git fetch --tags
git rev-parse restore-round55^{tree}    # باید 56320c73… باشد
```

همین عدد درخت در آزمایش بازسازی از گیت‌هاب به‌دست آمد؛ یعنی ۳۸۶ فایل، بایت‌به‌بایت.

## چیزی که در git نیست و باید جدا داشته باشی

کد کامل است، ولی **کلیدها** نیستند (و نباید باشند):

| متغیر | چیست | اگر نباشد |
|---|---|---|
| `OPENROUTER_API_KEY` | مدل‌های زبانی | سایت کار می‌کند؛ بخش‌های AI پیام «کلید تنظیم نشده» می‌دهند |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | سقف مصرف AI | AI با سقف محلی کار می‌کند |
| `NESHAN_API_KEY` | نقشه و فاصله | مسافر می‌تواند کلید خودش را داخل سایت وارد کند |
| `NEXT_PUBLIC_SITE_URL` | آدرس رسمی | خودکار از هاست تشخیص داده می‌شود |

روی Vercel این‌ها در Project → Settings → Environment Variables هستند و با
بازسازی مخزن **از بین نمی‌روند**. فایل نمونه: `.env.example`.

## دو نسخهٔ پشتیبان که مستقل از گیت‌هاب کار می‌کنند

1. `backups/safarino-round55.bundle` — کل تاریخچه در یک فایل ۵.۱ مگابایتی
   (`git clone safarino-round55.bundle`).
2. Vercel → Deployments → دیپلوی تگ `restore-round55` → **Promote**: همان سایت، همان لحظه.

## بعد از بازسازی، اگر خواستی روی `main` ادامه بدهی

```bash
git checkout -b main origin/main
git reset --hard restore-round55
git push --force-with-lease origin main
```
