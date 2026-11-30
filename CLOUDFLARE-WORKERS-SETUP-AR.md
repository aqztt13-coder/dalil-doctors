# نشر دليل عيادات البصرة على Cloudflare Workers

## سبب الصفحة البيضاء

كان المشروع يحتوي على واجهة React تُبنى بواسطة Vite، لكن الحزمة لم تكن تحتوي إعداد Workers يحدد مجلد ملفات الإنتاج `dist` ولا نقطة تشغيل لخدمات API. نشر ملفات المصدر مباشرةً لا يشغّل `src/main.tsx` في المتصفح؛ يجب تنفيذ بناء Vite أولاً ثم نشر ناتج `dist`.

كما كان الخادم يحفظ بيانات الإدارة في ملف محلي داخل `.data`. نظام الملفات في Workers ليس قاعدة بيانات دائمة، لذلك تم توصيل بيانات الإدارة بمخزن SQLite دائم داخل Durable Object واحد.

## المتطلبات

- Node.js إصدار حديث (Node 22.12 أو أحدث).
- حساب Cloudflare.
- مشروع Workers الحالي الذي يحمل الاسم `dalil-doctors`.

## إعداد الأسرار

من Cloudflare Dashboard افتح:

`Workers & Pages → dalil-doctors → Settings → Variables and Secrets`

أضف القيم التالية كـ **Secrets** (لا تضعها في ملفات الواجهة ولا في متغيرات تبدأ بـ `VITE_`):

| الاسم | المطلوب |
|---|---|
| `ADMIN_EMAIL` | البريد الإلكتروني الوحيد المصرّح له بإدارة الموقع |
| `ADMIN_PASSWORD` | كلمة مرور المدير، أو استخدم `ADMIN_PASSWORD_HASH` بدلاً منها |
| `ADMIN_PASSWORD_HASH` | اختياري؛ لا تستخدمه إلا إذا كان بصيغة المشروع `scrypt:<saltHex>:<hashHex>` |
| `SESSION_SECRET` | مطلوب: سر عشوائي طويل بطول 32 حرفاً على الأقل. يبقى ثابتاً بين عمليات النشر |
| `ADMIN_NAME` | اختياري؛ اسم العرض للمدير |
| `ADMIN_SETUP_TOKEN` | اختياري؛ لا يظهر للمستخدمين. إذا لم تضبط `SESSION_SECRET` يمكن استخدامه كمفتاح توقيع احتياطي بشرط أن يكون 32 حرفاً على الأقل، لكن الأفضل ضبط `SESSION_SECRET` بشكل مستقل |

استخدم `ADMIN_PASSWORD` أو `ADMIN_PASSWORD_HASH`، ولا تحتاج إلى ملء الاثنين معاً. لا تستخدم bcrypt؛ كود المشروع الحالي يتحقق من صيغة scrypt المذكورة أعلاه.

لتوليد `SESSION_SECRET` عشوائي على Windows باستخدام Node.js، نفّذ الأمر التالي ثم ضع الناتج في Cloudflare Secret:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## النشر من مجلد المشروع

افتح Terminal في مجلد المشروع نفسه، ثم نفّذ الأوامر بالترتيب:

```bash
npm install
npx --yes wrangler@4.169.0 login
npm run deploy:worker
```

أثناء أول نشر سيُنشئ Wrangler Durable Object وقاعدة SQLite المرتبطة به حسب ملف `wrangler.jsonc`. لا تحذف قسم `migrations` ولا تغيّر اسم `DirectoryStateDurableObject` بعد إنشائه.

تم ضبط اسم Worker في `wrangler.jsonc` على `dalil-doctors` حتى يحدّث النشر المشروع الذي رابطه الحالي من نمط `dalil-doctors.<account-subdomain>.workers.dev`.

## إعداد GitHub / Cloudflare Builds (إن كنت تستخدم النشر التلقائي)

- Root directory: مجلد المشروع الذي يحتوي `package.json` و`wrangler.jsonc`.
- Build/deploy command: `npm run deploy:worker`.
- لا تستخدم مجلد المشروع الأصلي كـ Static Assets directory.
- لا تضبط `dist` على أنه مصدر الملفات قبل أن ينفّذ أمر البناء.

يفضل أن يتم النشر بواسطة Wrangler لأن المشروع يحتاج Worker API وDurable Object، وليس موقعاً ثابتاً فقط.

## التحقق بعد النشر

افتح الموقع ثم تحقق من:

1. الصفحة الرئيسية والملفات الثابتة.
2. `https://YOUR-WORKER-URL/api/health` ويجب أن يعيد JSON فيه `ok: true`.
3. ظهور بيانات الدليل حتى دون تسجيل الدخول.
4. تسجيل دخول المدير فقط باستخدام `ADMIN_EMAIL` وكلمة المرور المحددة.
5. عدم قبول التسجيل العام أو ترقية أي حساب عادي إلى مدير.
6. إجراء تعديل تجريبي من لوحة الإدارة ثم إعادة تحميل الصفحة للتأكد من حفظه.

## تنبيه بشأن البيانات القديمة

ملف ZIP الذي تم فحصه لا يتضمن مجلد `.data` أو نسخة من قاعدة بيانات الخادم السابقة؛ لذلك لم يكن ممكناً نقل أي تعديلات إدارية مخزنة في ذلك الملف. بيانات الأطباء المضمّنة في `src/data/bundledDataset.json` لم يتم تعديلها. إذا كانت لديك نسخة احتياطية منفصلة من قاعدة بيانات الإدارة القديمة، احتفظ بها قبل النشر ولا تستبدلها؛ يلزم فحصها قبل استيرادها إلى قاعدة Durable Object الجديدة.
