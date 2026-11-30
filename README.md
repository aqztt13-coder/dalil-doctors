# دليل عيادات البصرة — Basra Medical Directory

تطبيق دليل طبي عربي (RTL) مبني باستخدام React وVite، مع وظائف API إدارية وتخزين محلي للعمل دون اتصال.

## التشغيل المحلي

**المتطلبات:** Node.js حديث.

```bash
npm install
npm run dev
```

## بناء واجهة الإنتاج

```bash
npm run build
```

ينتج البناء ملفات الموقع داخل `dist/`.

## النشر على Cloudflare Workers

هذا المشروع يحتاج إلى Worker لمعالجة `/api/*` وإلى Durable Object لتخزين بيانات الإدارة بصورة دائمة؛ لذلك لا تنشر مجلد المصدر كموقع ثابت فقط.

اتبع الدليل المفصل في [`CLOUDFLARE-WORKERS-SETUP-AR.md`](./CLOUDFLARE-WORKERS-SETUP-AR.md)، ثم نفّذ:

```bash
npm install
npx --yes wrangler@4.169.0 login
npm run deploy:worker
```

يستخدم إعداد النشر `wrangler.jsonc`، ويبني Vite أولاً ثم ينشر Worker وملفات `dist/`.

## بيانات المدير

تُضبط بيانات المدير وأسرار توقيع الجلسات داخل Cloudflare على أنها Secrets. لا تضعها في ملفات الواجهة أو في متغيرات تبدأ بـ `VITE_`. التسجيل العام غير مفعّل، ولا تمنح الواجهة وحدها أي صلاحية إدارية.
