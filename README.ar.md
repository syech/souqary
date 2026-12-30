![Souqary](docs/images/souqary.svg)

<p align="center"><a href="README.md">English</a> · <a href="README.id.md">Bahasa Indonesia</a> · <a href="README.ar.md">العربية</a></p>

<h1 align="center" dir="rtl">من محادثة واتساب إلى إيصال البيع</h1>

<p dir="rtl">سوقاري نظام نقاط بيع مفتوح المصدر للمتاجر التي تبيع عبر واتساب وفي المتجر. أجب عن أسئلة الأسعار من الكتالوج واقبل العربون وتابع المبلغ المتبقي لكل عميل.</p>

<p align="center" dir="rtl"><a href="https://syech.github.io/souqary/"><strong>جرّب الآن</strong></a>　·　<a href="#setup"><strong>التثبيت</strong></a>　·　<a href="#tour"><strong>جولة في المتجر</strong></a>　·　<a href="#flow"><strong>طريقة العمل</strong></a></p>

[![جرّب عملية بيع خلال ٣٠ ثانية](docs/images/demo.png)](https://syech.github.io/souqary/)

<h2 dir="rtl">جرّب عملية بيع خلال ٣٠ ثانية</h2>

<p dir="rtl">اختر نوع التمر وأضف ثلاث علب إلى السلة ثم اختر DP 50% لدفع النصف. راجع الرصيد في الإيصال وكرّر التجربة بكمية مختلفة مع خيار Bayar lunas للدفع الكامل.</p>

<p dir="rtl">التجربة بالإندونيسية والأسعار افتراضية والردود معدّة مسبقاً. لا تُرسل رسائل أو أموال. تُمسح التجربة عند إعادة تحميل الصفحة.</p>

<h2 dir="rtl">كيف يفهم مساعد سوقاري السؤال التالي؟</h2>

<p dir="rtl">«وكم سعر ثلاث علب؟» يستعين مساعد واتساب بالرسائل الأخيرة لتحديد المنتج ويأخذ الأسعار من الكتالوج وقواعد البيع. يمكن للموظف متابعة المحادثة والتحقق من الدفع.</p>

![مثال توضيحي لمحادثة واتساب](docs/images/flow.gif)

<a id="tour"></a>

<h2 dir="rtl">جولة في المتجر</h2>

<p dir="rtl">أدر الموردين وأوامر الشراء والمرتجعات والمصروفات والنقدية لكل وردية. تعرض شاشة البيع على الحاسوب عشرين منتجاً في شبكة من أربعة أعمدة وخمسة صفوف.</p>

<table>
<tr><td width="50%" dir="rtl"><strong>المبيعات وتنبيهات المخزون</strong><br><a href="docs/images/ringkasan.png"><img src="docs/images/ringkasan.png" alt="المبيعات وتنبيهات المخزون"></a></td><td width="50%" dir="rtl"><strong>نقطة البيع والطلبات المعلّقة</strong><br><a href="docs/images/kasir.png"><img src="docs/images/kasir.png" alt="نقطة البيع والطلبات المعلّقة"></a></td></tr>
<tr><td width="50%" dir="rtl"><strong>التكاليف والدفعات وتواريخ الصلاحية</strong><br><a href="docs/images/stok.png"><img src="docs/images/stok.png" alt="التكاليف والدفعات وتواريخ الصلاحية"></a></td><td width="50%" dir="rtl"><strong>العربون والرصيد المتبقي</strong><br><a href="docs/images/receipt.png"><img src="docs/images/receipt.png" alt="العربون والرصيد المتبقي"></a></td></tr>
</table>

<a id="setup"></a>

<h2 dir="rtl">اختر طريقة التثبيت</h2>

<p dir="rtl"><strong>ويندوز 64 بت · تجريبي</strong> — خصّص ٣ غيغابايت ومساحة إضافية للنسخ الاحتياطية. يتضمن المثبّت Node.js وPostgreSQL وهو غير موقّع. تحقّق من SHA256 قبل فتحه.</p>

**[تنزيل سوقاري لنظام ويندوز 64 بت · نسخة تجريبية بواجهة إندونيسية](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Windows / Panduan](desktop/README.md) · [SHA256](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

<p dir="rtl"><strong>الويب على خادمك</strong> — استخدم Node.js 24 وnpm وGit وقاعدة PostgreSQL جديدة على جهاز تديره.</p>

<p dir="rtl"><strong>Docker · معاينة</strong> — للويب فقط. للوصول عبر شبكة خاصة يجب أن يبقى الخادم قيد التشغيل.</p>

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

<a id="flow"></a>

<h2 dir="rtl">طريقة العمل</h2>

```mermaid
flowchart LR
  T["موظفو المتجر"] --> P["نقطة البيع"]
  W["WhatsApp"] <--> B["مساعد واتساب"]
  P --> C["الكتالوج والأسعار"]
  B --> C
  C --> D[(PostgreSQL)]
```

<p dir="rtl"><strong>هل أحتاج إلى مفتاح ذكاء اصطناعي للتجربة؟</strong> لا. جرّب المحاكاة أو شغّل الويب وحده. يحتاج بوت واتساب إلى جهاز يعمل ومتصل بالإنترنت. تتطلب خدمة الذكاء الاصطناعي السحابية مفتاحاً منفصلاً.</p>

<h2 dir="rtl">واتساب والخصوصية</h2>

<p dir="rtl">في التثبيت المحلي، أضف GROQ_API_KEY إلى .env لتفعيل ردود الذكاء الاصطناعي. أوقف خادم الويب وشغّل npm start وامسح الرمز من الأجهزة المرتبطة في واتساب. مكتبة Baileys غير رسمية وقد تبدأ الردود التلقائية فور الربط. استخدم حساباً تجريبياً أولاً. قد تتلقى الخدمات السحابية محتوى الرسائل وتفرض رسوماً.</p>

<p dir="rtl">أبقِ الخادم محلياً واحفظ نسخاً احتياطية منفصلة لقاعدة البيانات. لا تنشر ملف .env أو المحادثات أو جلسات الأجهزة. يعمل إنستغرام بالمحاكاة افتراضياً. تدعم نسخة Docker واجهة الويب فقط ولم تُختبر بالكامل بعد.</p>

<h2 dir="rtl">المساهمة</h2>

<p dir="rtl">أنشئ نسخة متفرعة وأرسل طلب دمج مع خطوات الاختبار وبيانات وهمية. تشمل الأولويات واجهة متعددة اللغات واختبارات التثبيت الآلية ومجموعة اختبارات عامة.</p>

<p dir="rtl">يمكنك استخدام البرنامج وتعديله وتوزيعه مجاناً بموجب ترخيص MIT مع الاحتفاظ بإشعار حقوق النشر ونص الترخيص.</p>

[MIT](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
