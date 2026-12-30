![Souqary](docs/images/souqary.svg)

**[تنزيل سوقاري لنظام ويندوز 64 بت · نسخة تجريبية بواجهة إندونيسية](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Windows / Panduan](desktop/README.md) · [SHA256](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

[English](README.md) · [Bahasa Indonesia](README.id.md) · [العربية](README.ar.md)

<h1 dir="rtl">من سؤال على واتساب إلى عملية بيع في المتجر</h1>

<p dir="rtl">سوقاري نظام نقاط بيع مفتوح المصدر تستضيفه على خادمك. تحقّق من المخزون وجهّز الطلبات واستلم العربون وتابع المبالغ المتبقية لعملاء المتجر وواتساب.</p>

[MIT](LICENSE.md) · Node.js 24 · PostgreSQL · [Docker Compose](compose.yaml) · [GitHub Issues](https://github.com/syech/souqary/issues)

<h2 dir="rtl">تعرّف على مساعد سوقاري الذكي</h2>

<p dir="rtl">عندما يسأل العميل «وكم سعر ثلاث عبوات؟» يستطيع المساعد الرجوع إلى الرسائل الأخيرة لتحديد المنتج. يعتمد حساب السعر على بيانات المتجر وقواعد التسعير. ويمكن للموظف تولّي المحادثة والتحقق من الدفع.</p>

![مثال توضيحي ببيانات وهمية. واجهة التطبيق متاحة بالإندونيسية حالياً.](docs/images/flow.gif)

<p dir="rtl">مثال توضيحي ببيانات وهمية. واجهة التطبيق متاحة بالإندونيسية حالياً.</p>

<h2 dir="rtl">جولة في النظام</h2>

<h3 dir="rtl">مبيعات اليوم والمبالغ المستحقة وتنبيهات المخزون</h3>

![مبيعات اليوم والمبالغ المستحقة وتنبيهات المخزون](docs/images/ringkasan.png)

<h3 dir="rtl">ابحث في شبكة المنتجات ٤ × ٥ وعلّق الطلبات واقبل الدفعات الجزئية وأصدر الإيصالات</h3>

![ابحث في شبكة المنتجات ٤ × ٥ وعلّق الطلبات واقبل الدفعات الجزئية وأصدر الإيصالات](docs/images/kasir.png)

<h3 dir="rtl">تابع تكلفة الشراء والدفعات والوحدات وتواريخ الصلاحية</h3>

![تابع تكلفة الشراء والدفعات والوحدات وتواريخ الصلاحية](docs/images/stok.png)

<h3 dir="rtl">المشتريات والمالية</h3>

<p dir="rtl">أدر الموردين وأوامر الشراء والمرتجعات والمصروفات وورديات الصندوق وديون العملاء.</p>

<h2 dir="rtl">التثبيت</h2>

<p dir="rtl">استخدم قاعدة PostgreSQL جديدة وثبّت Node.js 24 وnpm وGit. تستخدم الأمثلة PowerShell.</p>


```powershell
git clone https://github.com/syech/souqary.git
cd souqary
npm.cmd ci
Copy-Item .env.example .env
```


<p dir="rtl">ضع رابط قاعدة البيانات في DATABASE_URL داخل ملف .env واختر كلمة مرور فريدة من ١٦ حرفاً على الأقل للمتغير INITIAL_OWNER_PASSWORD.</p>


```powershell
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run init:owner
```


<p dir="rtl">احذف INITIAL_OWNER_PASSWORD من الملف بعد إنشاء الحساب. شغّل التطبيق وسجّل الدخول باسم owner.</p>


```powershell
npm.cmd run start:web
```


[Souqary · localhost](http://127.0.0.1:3000)

<h2 dir="rtl">نسخة تجريبية عبر Docker Compose</h2>

<p dir="rtl">بدلاً من التثبيت المحلي، استنسخ المشروع وانسخ .env.example إلى .env. اضبط POSTGRES_PASSWORD على سلسلة طويلة وعشوائية من الحروف والأرقام. شغّل Docker وانتظر اكتمال ترحيل قاعدة البيانات. ينشئ الأمر الثاني حساب المالك مرة واحدة ويطلب منك كلمة المرور.</p>


```powershell
docker compose up -d --build
docker compose run --rm web sh -c 'stty -echo; printf "Owner password: "; read -r INITIAL_OWNER_PASSWORD; stty echo; export INITIAL_OWNER_PASSWORD; npm run init:owner'
```


<h2 dir="rtl">واتساب والخصوصية</h2>

<p dir="rtl">في التثبيت المحلي، أضف GROQ_API_KEY إلى .env لتفعيل ردود الذكاء الاصطناعي. أوقف خادم الويب وشغّل npm start وامسح الرمز من الأجهزة المرتبطة في واتساب. مكتبة Baileys غير رسمية وقد تبدأ الردود التلقائية فور الربط. استخدم حساباً تجريبياً أولاً. قد تتلقى الخدمات السحابية محتوى الرسائل وتفرض رسوماً.</p>

<p dir="rtl">أبقِ الخادم محلياً واحفظ نسخاً احتياطية منفصلة لقاعدة البيانات. لا تنشر ملف .env أو المحادثات أو جلسات الأجهزة. يعمل إنستغرام بالمحاكاة افتراضياً. تدعم نسخة Docker واجهة الويب فقط ولم تُختبر بالكامل بعد.</p>

<h2 dir="rtl">المساهمة</h2>

<p dir="rtl">أنشئ نسخة متفرعة وأرسل طلب دمج مع خطوات الاختبار وبيانات وهمية. تشمل الأولويات واجهة متعددة اللغات واختبارات التثبيت الآلية ومجموعة اختبارات عامة.</p>

<p dir="rtl">يمكنك استخدام البرنامج وتعديله وتوزيعه مجاناً بموجب ترخيص MIT مع الاحتفاظ بإشعار حقوق النشر ونص الترخيص.</p>

[MIT](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
