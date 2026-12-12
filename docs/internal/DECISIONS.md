# 🧭 تصمیم‌های معماری (ADR)

> هر تصمیم مهم با دلیل و بدیل‌های ردشده ثبت می‌شود. تصمیم‌های جدید به انتها اضافه شوند.

---

## ADR-001 — پلتفرم: PWA (وب‌اپ آفلاین)
**تاریخ:** ۱۴۰۵/۰۴/۲۰ (2026-07-11) · **وضعیت:** تأییدشده توسط کاربر

**تصمیم:** فاز ۱ به‌صورت PWA ساخته می‌شود؛ فاز ۲ با Capacitor به APK تبدیل خواهد شد.

**دلیل:** کاملاً آفلاین با Service Worker؛ قابل نصب روی موبایل؛ در محیط توسعه فعلی قابل تست و پیش‌نمایش؛ مسیر مهاجرت ساده به اندروید.

**بدیل‌های ردشده:** Flutter (پیش‌نمایش زنده در محیط ابری ممکن نبود)، React Native/Expo (وابسته به سرویس بیلد ابری).

---

## ADR-002 — ذخیره‌سازی: JSON استاتیک + IndexedDB (Dexie)
**وضعیت:** پذیرفته

**تصمیم:** محتوای سؤالات به‌صورت فایل‌های JSON همراه اپ حمل و در اولین اجرا (نسخه‌دار) به IndexedDB وارد می‌شود. وضعیت کاربر (نتایج، کارت‌های SM-2، تنظیمات) فقط در IndexedDB نگه‌داری می‌شود.

**دلیل:** IndexedDB معادل استاندارد SQLite در وب است؛ Dexie API تمیز و indexed query می‌دهد؛ JSON استاتیک، افزودن سؤالات جدید را به یک PR ساده تبدیل می‌کند.

**بدیل ردشده:** sql.js/wa-sqlite (حجم WASM ~۱MB و پیچیدگی persistence بدون مزیت واقعی برای این حجم داده).

---

## ADR-003 — استایل: CSS خالص با متغیر، بدون فریمورک
**وضعیت:** پذیرفته

**تصمیم:** توکن‌های طراحی در `tokens.css`؛ بدون Tailwind/UI-kit.

**دلیل:** کنترل کامل RTL و تم دوگانه؛ حجم باندل کوچک (مهم برای موبایل‌های افغانستان)؛ پالت سفارشی لاجورد/زعفرانی.

---

## ADR-004 — مسیریابی: HashRouter + `base: './'`
**وضعیت:** پذیرفته

**دلیل:** خروجی استاتیک روی هر هاستی (GitHub Pages، فایل لوکال، WebView اندروید) بدون تنظیم سرور کار می‌کند.

---

## ADR-005 — فونت: Vazirmatn باندل‌شده لوکال
**وضعیت:** پذیرفته

**تصمیم:** فقط وزن‌های 400/500/700 از پکیج npm با `@font-face` باندل می‌شود.

**دلیل:** شرط آفلاین کامل — هیچ CDN ای مجاز نیست؛ Vazirmatn پشتیبانی عالی دری/پشتو و ارقام فارسی (ss01) دارد.

---

## ADR-006 — ساختار آزمون کامل: ۱۶۰ سؤال / ۱۸۰ دقیقه
**وضعیت:** پذیرفته (قابل تنظیم)

**تصمیم:** blueprint آزمون کامل در `subjects.ts` به‌صورت داده تعریف می‌شود، نه هاردکد — تا با تغییر ساختار رسمی کانکور فقط یک فایل عوض شود.

---

## ADR-007 — مهاجرت schema به ساختار native سؤالات واقعی (رهنمون ۱۴۰۵)
**تاریخ:** ۱۴۰۵/۰۴/۲۱ · **وضعیت:** پذیرفته

**تصمیم:** با دریافت `questions.json` واقعی (۵۷ سؤال رهنمون ۱۴۰۵ با ساختار `question/options[].correct/why_correct/why_wrong/explanation/chapter_ref/verified`)، مدل داده (`schema.ts`) عیناً با این ساختار یکی شد — نه یک لایهٔ adapter بین دو فرمت. بانک نمونهٔ ۶۵ سؤالی قبلی (فرمت `stem/correctIndex/studyHint`) حذف شد.

**تغییرات کلیدی:**
- `correctIndex` دیگر ذخیره نمی‌شود؛ همیشه با `getCorrectIndex(q) = options.findIndex(o => o.correct)` محاسبه می‌شود.
- `SubjectId`/`Difficulty` از enum ثابت به `string` تغییر کرد؛ فهرست مضامین (`SUBJECTS`) در `subjects.ts` با `computeSubjects()` از خودِ داده استخراج می‌شود، نه هاردکد. آیکون هر مضمون در یک نگاشت جدا (تزئینی، نه محتوای سؤال) نگه‌داری می‌شود تا مضامین ناشناس هم آیکون پیش‌فرض بگیرند.
- فیلتر `verified===true` فقط در build پروداکشن (`import.meta.env.PROD`) اعمال می‌شود؛ در dev همه سؤالات (برای بازبینی) دیده می‌شوند.
- `QuestionView` برای پاسخ غلط، هم `question.explanation` (چرا درست، درست است) و هم `option.why_wrong` گزینهٔ انتخابی کاربر را در یک کادر مجزا و برجسته (سرخ) نشان می‌دهد — این تمایز محصول عمداً حفظ شد.

**دلیل:** درخواست صریح «هیچ فیلد را هاردکد نکن؛ همه از questions.json خوانده شود تا بچ‌های بعدی بدون تغییر کد اضافه شوند» با یک منبع واحد حقیقت بهتر برآورده می‌شود تا نگه‌داری دو فرمت موازی (ریسک ناهم‌خوانی، پیچیدگی adapter). چون بانک نمونهٔ قبلی صرفاً placeholder توسعه بود (نه محتوای واقعی کانکور)، حذف آن هزینه‌ای نداشت.

**بدیل ردشده:** لایهٔ adapter بین دو schema — پیچیدگی بیشتر بدون فایدهٔ واقعی، چون دادهٔ نمونه قبلی قرار نبود در پروداکشن بماند.

---

## ADR-008 — ابزار ادغام بچ (`scripts/merge-batch.mjs`) به‌جای نُرمال‌سازی در runtime
**تاریخ:** ۱۴۰۵/۰۴/۲۱ · **وضعیت:** پذیرفته

**زمینه:** بچ دوم سؤالات (۱۳ سؤال ریاضی) با شکل خام کاملاً متفاوتی رسید: `options` آرایهٔ رشته + `correct_index` عددی (نه آبجکت‌های `{text,correct,...}`)، `chapter` جدا از `topic`، `why`/`why_wrong[]` (نه `explanation`/`why_correct`/`why_wrong` روی هر گزینه)، و بدون wrapper سطح‌بالا. همچنین نام‌های هم‌معنیِ متفاوت: مضمون «ریاضی» به‌جای «ریاضیات»، سختی «سخت» به‌جای «دشوار».

**تصمیم:** به‌جای افزودن پیچیدگی به مسیر runtime اپ (تشخیص شکل + نُرمال‌سازی هر بار که اپ لود می‌شود)، یک اسکریپت Node مستقل (`scripts/merge-batch.mjs`) ساخته شد که:
1. شکل خام ورودی را تشخیص می‌دهد (canonical یا flat/correct_index)
2. به schema.ts's `Question` نُرمال می‌کند (`getCorrectIndex` دیگر لازم نیست چون correct روی گزینه‌ها ست می‌شود)
3. نام‌های هم‌معنی مضمون/سختی را یکدست می‌کند (`SUBJECT_ALIASES`, `DIFFICULTY_ALIASES`) تا در UI به‌جای دو چیپ جدا («ریاضی» و «ریاضیات») یک بانک یکدست دیده شود
4. اعتبارسنجی می‌کند (دقیقاً یک گزینه correct، فیلدهای اجباری) و تکراری‌ها را بر اساس id رد می‌کند
5. مستقیم در `src/data/bank/questions.json` merge و ذخیره می‌کند

**دلیل:** `questions.json` منبع واحد حقیقتِ *اپ* است (ADR-007)، اما منبع واحد حقیقتِ *تولیدکنندگان محتوا* نیست — بچ‌های خام از منابع/قالب‌های مختلف می‌رسند. جدا کردن «نُرمال‌سازی زمان ادغام» (یک‌بار، در اسکریپت) از «کد زمان اجرای اپ» (همیشه یک شکل ساده) هم کد اپ را ساده نگه می‌دارد و هم هر بچ جدید با شکل ناآشنا فقط به یک تابع normalize کوچک در همین اسکریپت نیاز دارد، نه تغییر در schema.ts یا کامپوننت‌ها.

**بدیل ردشده:** لایهٔ نُرمال‌سازی در `bank/index.ts` که هر بار اپ بارگذاری می‌شود شکل هر سؤال را حدس بزند — کندتر، پیچیده‌تر برای دیباگ، و باگ در نُرمال‌سازی مستقیم روی کاربر اثر می‌گذارد نه روی مرحلهٔ آماده‌سازی داده.

---

## ADR-009 — پوشه `content/questions` + اعتبارسنجی سخت‌گیرانه به‌عنوان دروازه کیفیت
**تاریخ:** ۱۴۰۵/۰۴/۲۲ · **وضعیت:** پذیرفته

**تصمیم:** فایل خام هر بچ سؤال در `content/questions/` نگه‌داری می‌شود و `scripts/merge-batch.mjs` بدون آرگومان اجرا می‌شود: خودش فایل‌های جدید یا تغییرکرده را (با مقایسه هش SHA-256 در `content/questions/.merged.json`) پیدا و ادغام می‌کند. اعتبارسنجی از «هشدار» به **دروازه** ارتقا یافت — هر سؤالی که یکی از این شرط‌ها را نداشته باشد وارد بانک نمی‌شود و با دلیل دقیق گزارش می‌شود:

- `correct_index` عددیِ غیر null و داخل محدوده گزینه‌ها (یا در شکل canonical: دقیقاً یک `correct:true`)
- دقیقاً **۴ گزینه** (`REQUIRED_OPTION_COUNT`)
- `verified === true`
- `explanation`، `chapter_ref`، متن هر گزینه، و `why_correct`/`why_wrong` همه موجود

**دلیل:** خط دفاع اول کیفیت، انسانی است (کسی که بچ را تهیه می‌کند). خط دوم باید ماشینی و غیرقابل‌دورزدن باشد، چون یک سؤال با جواب درستِ نامشخص در یک اپ آمادگی کانکور، بدتر از نبودن آن سؤال است. آرشیو خام در `content/questions/` باعث می‌شود منشأ هر سؤال قابل‌ردیابی بماند و ادغام مجدد (idempotent) بی‌خطر باشد.

**نکته اجرایی:** یک سؤال از قبل در بانک (`rahnamoon-1405-r1-q21`) با `verified:false` باقی مانده — عمداً برای بازبینی انسانی نگه داشته شده و در پروداکشن (`import.meta.env.PROD`) به کاربر نمایش داده نمی‌شود. با دروازه جدید، چنین سؤالی دیگر از مسیر ادغام وارد نمی‌شود.

**بدیل ردشده:** پذیرفتن سؤال ناقص با برچسب هشدار — ریسک می‌کرد سؤال بی‌جوابِ درست به دست دانش‌آموز برسد؛ رد کامل، شکست را زودتر و در جای ارزان‌تر (زمان ادغام) آشکار می‌کند.

---

## ADR-010 — `topic` (دستهٔ درشت) در برابر `chapter_ref` (زیرمبحث ریز)
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته

**زمینه:** بازبینی دو-محورهٔ کد (محور Spec) کشف کرد که `normalizeFlatShape` در
`scripts/merge-batch.mjs` مقدار `chapter` را در **هر دو** فیلد `topic` و `chapter_ref`
می‌گذاشت، در حالی که بچ‌های خام هر دو را جدا دارند (`topic: "مشتق"` و
`chapter: "مشتق چندجمله‌ای درجه اول"`). `topic` درشت دور ریخته می‌شد.

**اثر اندازه‌گیری‌شده (پیش از اصلاح):** ۱۱۶ سؤال → **۱۰۲ مبحث مجزا، ۹۰ تک‌سؤالی**؛
ریاضیات ۶۵ سؤال → ۵۵ مبحث؛ «مشتق» زیر ۷ رشتهٔ متفاوت پخش شده بود. یعنی الزام ۳
(«نتایج را بر اساس subject و بعد topic گروپ کن») به ازای هر سؤال یک چیپ می‌ساخت و
فیلتر مبحث در الزام ۵ حدود ۱۰۰ چیپ بی‌فایده نشان می‌داد.

**تصمیم:** این دو فیلد نقش متفاوت دارند و هرگز یکی نمی‌شوند:
- `topic` = **دستهٔ درشت**؛ گروه‌بندی کارنامه و فیلتر بانک با آن کار می‌کنند.
- `chapter_ref` = **زیرمبحث ریز**؛ فقط برای «پیشنهاد مطالعه».

نگاشت اصلاح شد به `topic: q.topic || q.chapter` و `chapter_ref: q.chapter || q.chapter_ref || q.topic`،
و `topic` به دروازهٔ اعتبارسنجی (ADR-009) اضافه شد. ۵۹ سؤال قبلاً ادغام‌شده یک‌بار از
روی فایل‌های خام `content/questions/` بازنگاشت شدند.

**نتیجهٔ اندازه‌گیری‌شده (پس از اصلاح):** ۱۰۲ → **۷۵ مبحث**، تک‌سؤالی‌ها ۹۰ → ۵۴،
ریاضیات ۵۵ → ۳۲ مبحث، و «مشتق» یک دستهٔ واحد با ۷ سؤال شد.

**باقی‌مانده (خارج از این ADR):** ۵۷ سؤال شکل canonical (`batch0_core_57`) خودشان
`topic` ریزدانه دارند (مثل «گراف توابع — انتقال») و املای ناهمسان («انتیگرال»/«انتگرال»).
این مشکل **داده** است نه کد، و به تکت wayfinder «نگاشت سؤالات موجود به نصاب» واگذار می‌شود.

---

## ADR-011 — ارتقای خودکار `BANK_VERSION` هنگام ادغام
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته

**تصمیم:** `scripts/merge-batch.mjs` پس از هر ادغام موفق، خودش `BANK_VERSION` را در
`src/data/bank/index.ts` یک واحد بالا می‌برد (به‌جای چاپ یادآوری برای ویرایش دستی).

**دلیل:** قید کاربر «بچ‌های بعدی سؤالات بدون تغییر کد اضافه شوند» با ویرایش دستیِ یک
ثابت در فایل TypeScript نقض می‌شد. بدتر: فراموش‌کردن آن باعث می‌شد seed دوباره اجرا نشود و
کاربرانِ فعلی سؤالات جدید را **هرگز نبینند** — شکستی خاموش.

**بدیل ردشده:** هش محتوای بانک به‌جای شماره نسخه — تغییر بزرگ‌تری در `seed.ts` می‌خواست
بدون سود عملی، چون شمارنده هم همان کار را می‌کند.

---

## ADR-012 — حذف پیش‌بینی قبولی از v0.3
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** پیش‌بینی قبولی از نسخه v0.3 حذف شد و به v0.4 موکول شد. v0.3 فقط شامل برنامه‌ریز،
پیگیری و کارت هدف (نمایش cutoff) است. پیش‌بینی فقط زمانی برمی‌گردد که دادهٔ واقعی شاگردان
برای کالیبراسیون موجود باشد.

**دلیل:** نداشتن فورمول رسمی نمره‌دهی و پایبندی به قاعدهٔ صداقت (عدم ارائهٔ عدد تخمینی
بدون پایهٔ محکم).

**اثر:** جدول فازبندی [مشخصات برنامه‌ریز و پیش‌بینی](FEATURE_SPEC_planner_prediction.md) §۷ با این ADR نقض می‌شود —
ADR مرجع است. تکت wayfinder «از کارنامه تا نمرهٔ تخمینی» تا رسیدن دادهٔ کالیبراسیون معلق است.
نمایش cutoff (بدون تخمین نمرهٔ شاگرد) در v0.3 مجاز می‌ماند چون ادعای پیش‌بینی نیست.

---

## ADR-013 — درخت نصاب جدا تألیف می‌شود
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** درخت نصاب (`curriculum.json`) به‌صورت دستی و جدا از بانک سؤالات تألیف می‌شود.
سؤالات جدید باید به گره‌های معتبر این درخت نگاشت شوند.

**دلیل:** استخراج نصاب از سؤالات فعلی ممکن نیست (پوشش کم) و مضامین انسانی هنوز سؤال ندارند
اما برنامه‌ریز باید برای آن‌ها برنامه بسازد.

**شاهد عددی (بانک ۱۱۶ سؤالی):** کیمیا ۲۳ سؤال / ۱۸ مبحث · فزیک ۱۵ / ۱۳ · بیولوژی ۱۳ / ۱۲ —
یعنی تقریباً «هر سؤال یک مبحث». به‌علاوه املای ناهمسان: `انتیگرال`/`انتگرال` ·
`کیمیای عضوی`/`کیمیای ارگانیک` · `مومنتم`/`مومنتم خطی`.

**اثر بر ابزار ادغام:** `scripts/merge-batch.mjs` باید اعتبارسنجی سومی بگیرد — رد سؤالی که
`topic` آن به گرهٔ معتبر نصاب نگاشت نمی‌شود.

---

## ADR-014 — واحد مضامین حفظی: عنوان درس + صفحهٔ وابسته به چاپ
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** برای مضامین حفظی، واحد اصلی «عنوان درس» است که در چاپ‌های مختلف ثابت می‌ماند.
شمارهٔ صفحه به‌عنوان راهنمای ثانوی و با ذکر «چاپ مرجع» (مثلاً چاپ ۱۴۰۵) نمایش داده می‌شود.

**دلیل:** مقاومت در برابر تغییرات چاپ کتاب‌های درسی توسط وزارت معارف.

---

## ADR-015 — ساختار درخت نصاب و وضعیت شاگرد
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** ساختار درخت: **مضمون → کتاب صنفی (۱۰، ۱۱، ۱۲) → فصل/درس**. کانکور از هر سه صنف
۱۰، ۱۱ و ۱۲ سؤال می‌آورد. وضعیت شاگرد در آنبوردینگ یکی از این ۴ حالت است:
**{صنف ۱۰، صنف ۱۱، صنف ۱۲، فارغ}**.

**دلیل:** تطابق با واقعیت کتاب‌های درسی و مواد امتحان کانکور.

**اثر:** `FEATURE_SPEC` §۲ که وضعیت را «صنف ۱۱ / صنف ۱۲ / فارغ» نوشته بود اصلاح می‌شود —
صنف ۱۰ افزوده شد. صنف یک **سطح در درخت** است (کتاب صنفی)، نه برچسب روی مبحث.

---

## ADR-016 — مدل یکپارچه برای مضامین تمرینی و حفظی
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** یک مدل دادهٔ واحد برای همهٔ مضامین استفاده می‌شود، اما هر گره یک **«نشانِ نوع»**
(تمرینی یا حفظی) دارد. برنامه‌ریز بر اساس این نشان، فعالیت مناسب (حل تست یا خواندن متن)
را پیشنهاد می‌دهد.

**دلیل:** جلوگیری از دوپاره‌شدن منطق برنامه‌ریز و کارنامه.

---

## ADR-017 — ساختار ذخیرهٔ برنامهٔ مطالعه (`plan_state`)
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** برنامهٔ شاگرد شامل دو بخش است: ۱) **«سربرگ تعهد»** (رشته، دانشگاه، تاریخ کانکور
و...) و ۲) **«برگه‌های وظیفه»** (هر کار روزانه یک رکورد جدا در Dexie/IndexedDB).

**دلیل:** امکان تغییر، جابه‌جایی و تیک‌زدن وظایف بدون بازنویسی کل برنامه.

**اثر:** با ADR-002 هم‌راستاست — وضعیت کاربر فقط در IndexedDB می‌ماند. دو جدول جدید در
`src/db/db.ts` لازم می‌شود (سربرگ تعهد + برگه‌های وظیفه)، نه یک شیء بزرگ یکپارچه.

---

## ADR-018 — رفتار بازچینی برنامه (Replanning)
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** هنگام بازچینی (به‌دلیل عقب‌افتادگی یا تغییر تعهد)، **هیچ برگه‌ای پاک نمی‌شود**.
برگه‌ها وضعیت جدید (منتقل‌شده / حذف‌شده با دلیل) می‌گیرند و اپ **«خلاصهٔ تغییرات»** را
صادقانه به شاگرد نشان می‌دهد.

**دلیل:** رعایت قاعدهٔ صداقت و حفظ تاریخچهٔ تلاش شاگرد.

---

## ADR-019 — اولویت ساینس در وزن‌دهی (لحن استراتژیک)
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** مضامین ساینسی در وزن‌دهی پایه اولویت دارند. لحن اپ **«استراتژیک»** است
(چون سؤالات ساینس تحلیلی است و مزیت رقابتی می‌سازد) و **هرگز ادعای «ضریب رسمی»
بدون سند** مطرح نمی‌شود.

**دلیل:** واقعیت رقابت در کانکور و پایبندی به قاعدهٔ صداقت (نداشتن سند رسمی برای ضرایب).

---

## ADR-020 — مدل وزن‌دهی ترکیبی (استراتژی رشته + اصلاح ضعف)
**تاریخ:** ۱۴۰۵/۰۵/۱۴ · **وضعیت:** پذیرفته‌شده

**تصمیم:** تخصیص زمان در دو مرحله است: ۱) **پایه** بر اساس استراتژی رشتهٔ هدف.
۲) **اصلاح محدود** بر اساس نقاط ضعف شاگرد — وقت اضافی از مضامین کم‌اهمیت‌تر برداشته
می‌شود، **نه از ستون‌های اصلی رشته**. مرزهای زمانی (مثلاً ماه آخر) شکسته نمی‌شوند.

**دلیل:** رفتار معلم خوب: حفظ ستون‌های اصلی رشته و پوشش چاله‌های بزرگ بدون آسیب به
استراتژی کلی.

**اثر:** «ضریب ضعف شاگرد» در `FEATURE_SPEC` §۳.۳ که به‌صورت ضرب ساده نوشته شده بود، با این
ADR به یک اصلاح **کران‌دار** تبدیل می‌شود. جدول §۳.۵ (سوئیچ ضعف/قوت بر اساس زمان) به‌قوت
خود باقی است و همان «مرزهای زمانی» است که شکسته نمی‌شود.

---

## ADR-021 — ذخیرهٔ پیشرفت آفلاین، مهاجرت Dexie v2 و دروازهٔ تست CI
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:**

- تعریف Dexie نسخهٔ ۱ برای مهاجرت حفظ می‌شود. در نسخهٔ ۲، کلید بولی و
  غیرقابل‌ایندکس `correct` از ایندکس‌های جدول `answers` برداشته می‌شود و
  مقدار آن در رکورد پاسخ باقی می‌ماند.
- تطبیق `bankVersion` و `bankEnv`، جایگزینی سؤالات و ثبت هر دو نشان در یک
  تراکنش انجام می‌شود. تغییر محیط `dev` یا `prod` بانک فعال را دوباره بارگذاری می‌کند.
- پشتیبان JSON آفلاین نسخه‌دار فقط پیشرفت را دربر می‌گیرد. بازیابی پس از
  اعتبارسنجی، کارنامه‌ها، پاسخ‌ها، کارت‌های مرور و آزمون نیمه‌کاره را در یک
  تراکنش جایگزین می‌کند. جدول‌های `questions` و `meta` دست‌نخورده می‌مانند.
- ثبت کارنامه برای یک شناسهٔ آزمون تکرارپذیر است. پاسخ غلط کارت مرور را
  اضافه یا فوراً دوباره سررسید می‌کند. سؤال بی‌جواب وارد صف نمی‌شود.
- ابزار ادغام، فقط فیلدهای شناخته‌شدهٔ بانک را می‌نویسد و هر ردیف نامعتبر
  را با دلیل گزارش می‌کند. گزینهٔ `--strict` در صورت رد شدن ردیف، کد خروج ۱
  می‌دهد. ترتیب نوشتن بانک، نسخه و سپس فهرست ادغام است.
- گردش کار GitHub Pages پیش از بررسی TypeScript و ساخت، `npm run test` را
  اجرا می‌کند. شکست هر تست انتشار را متوقف می‌کند.

**دلیل:** مهاجرت و بازیابی باید پیشرفت شاگرد را حفظ کنند. تراکنش‌ها جلوی ثبت
ناقص را می‌گیرند و تست‌های پایگاه داده و بانک، همین ضمانت‌ها را پیش از انتشار
بررسی می‌کنند.

---

## ADR-022 — یک گرهٔ اصلی نصاب برای هر سؤال
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:** هر سؤال دقیقاً یک `curriculum_node_id` معتبر و هم‌مضمون دارد.
`topic` با عنوان گرهٔ اصلی همگام است و `chapter_ref` ارجاع مطالعه را نگه می‌دارد.
سؤال چندفصلی می‌تواند `secondary_node_ids` داشته باشد. شناسه‌های فرعی معتبر و
یکتا هستند و شناسهٔ اصلی را تکرار نمی‌کنند.

**دلیل:** گرهٔ اصلی، گروه‌بندی بانک و کارنامه و پیوند تمرین به درس را یکدست
می‌کند. پیوند فرعی ارتباط آموزشی با فصل دیگر را حفظ می‌کند.

**اثر:** هر ۱۱۶ سؤال نگاشت شد. شمار مباحث متمایز از ۷۵ به ۴۴ رسید. schema بانک
`0.5.0` و `BANK_VERSION` برابر ۹ است.

---

## ADR-023 — فهرست تخت نصاب و دروازهٔ سوم ادغام
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:** `src/data/curriculum.json` فهرست تخت و یکدست ۱۵۵ گره برای ۱۰ مضمون در
صنوف ۱۰ تا ۱۲ است. هر گره شناسهٔ پایدار، صنف، ترتیب آموزشی و عنوان دارد و
می‌تواند نام‌های هم‌معنی داشته باشد. مضمون و صنف ساختار درخت را در لودر تعیین می‌کنند.
شناسهٔ معیار مضمون دینی در برنامه «علوم دینی» است.

**دروازهٔ سوم ادغام:** اسکریپت شناسهٔ صریح گرهٔ اصلی را بررسی می‌کند یا گره را با
عنوان یا نام هم‌معنی یکتا در همان مضمون پیدا می‌کند. نگاشت نامعتبر یا مبهم و
شناسه‌های فرعی نامعتبر یا تکراری رد می‌شوند. عنوان رسمی گره در `topic` ذخیره می‌شود.

**دلیل:** شالودهٔ مشترک نصاب، ترتیب آموزشی مباحث و نشان صنف را از داده تعیین می‌کند
و نگاشت سؤالات تازه به نصاب را پیش از ورود به بانک تضمین می‌کند.

---

## ADR-024 — کارت هدف و دادهٔ تاریخی قبولی عمومی ۱۴۰۵
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:** `src/data/cutoffs.ts` جدول `kankor_1405_cutoffs.json` را آفلاین می‌خواند.
برای ۳۳۴ رشته و پوهنتون در ۱۳ دسته، شناسه از نام نُرمال‌شدهٔ دسته و رشته به‌صورت
قطعی ساخته می‌شود. تغییر ترتیب ردیف یا نمره، شناسهٔ هدف را عوض نمی‌کند.

**دلیل و اثر:** کارت هدف در کنار آمار تاریخی ۱۴۰۵، سال مرجع، تغییر سالانهٔ نمره‌ها،
پوشش قبولی عمومی بدون سهمیه‌های ولایتی و تضمین‌نشدن قبولی را همیشه نشان می‌دهد.
پیش‌بینی نمره و احتمال قبولی تا کالیبراسیون معلق است (ADR-012).

---

## ADR-025 — برنامه‌ریز آفلاین v0.2، ذخیرهٔ Dexie v3 و پشتیبان نسخهٔ ۲
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:** Dexie v3 تعهدها را در `commitments` و وظیفه‌های مستقل را در `planTasks`
نگه می‌دارد (ADR-017). زمان‌بندی، وزن‌دهی و بازچینی در موتور خالص آفلاین و با تاریخ
UTC انجام می‌شوند. آن‌بوردینگ، برنامهٔ روزانه، درس کورس و آزمون فردا از همین موتور
استفاده می‌کنند. بازچینی ابتدا شمار جابه‌جایی، حفظ و برداشتن وظیفه‌ها و دلیل هر مورد
برداشته‌شده را نشان می‌دهد. تاریخچه پس از تأیید حفظ می‌شود (ADR-018).

**پشتیبان و بازیابی:** JSON نسخهٔ ۲ هر شش جدول پیشرفت را یک‌جا نگه می‌دارد. نسخهٔ ۱
هنوز قابل بازیابی است و جدول‌های برنامه هنگام بازیابی آن تهی می‌شوند. بازیابی و پاک‌کردن
پیشرفت تراکنشی‌اند. بانک سؤال و نشان‌های آن جدا می‌مانند.

**دلیل:** برنامه، هدف و تاریخچهٔ شاگرد بدون اتصال اینترنت قابل استفاده و بازیابی‌اند.
ثبت جداگانهٔ هر وظیفه باعث می‌شود تغییر یک کار، اطلاعات سایر وظیفه‌ها را بازنویسی نکند.

---

## ADR-026 — جداسازی جهت فورمول‌های ساینس در متن دری
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:** `segmentMathText()` فورمول‌های درون‌خطی با نشانهٔ `$...$` و عبارت‌های
رایج ریاضیات، کیمیا و فزیک را تشخیص می‌دهد. `MathText` هر عبارت را با
`<bdi dir="ltr">` در متن راست‌به‌چپ جدا می‌کند. نشانه‌های فورمول صریح از نمایش
برداشته می‌شوند و متن منبع بدون تغییر در بانک می‌ماند.

**دلیل و اثر:** جداسازی بومی مرورگر ترتیب قوس‌ها، علامت‌ها و عملگرها را در
حالت آفلاین حفظ می‌کند. کتابخانهٔ سنگینی مثل MathJax و وابستگی به CDN لازم
نیست. عبارت‌های دراز روی صفحهٔ کوچک می‌شکنند. متن دری، توضیح پاسخ درست و
توضیح برجستهٔ گزینهٔ غلط همچنان در جای خود نمایش داده می‌شوند.

---

## ADR-027 — چرخه‌های تطبیقی ۴ تا ۸ آزمون و روز پایانی آرام
**تاریخ:** ۱۴۰۵/۰۹/۱۵ · **وضعیت:** پذیرفته‌شده

**تصمیم:** در ۳۰ روز آخر، صفحهٔ برنامه بر اساس پنج کارنامهٔ اخیر آزمون کامل،
چهار دور پایه پیشنهاد می‌کند. اختلاف دست‌کم ۱۵ واحد درصد میان بیشترین و کمترین
درصد پاسخ‌های درست، یا میانگین زیر ۵۰ درصد در دست‌کم دو مضمون، هر کدام دو دور
می‌افزاید. برنامه برای هر دور به اندازهٔ سه روز از بازهٔ باقی‌مانده ظرفیت در نظر
می‌گیرد. وقتی فرصت کمتر از ۱۲ روز باشد، تعداد دورها می‌تواند به زیر چهار برسد.
این درصدها فقط از کارنامه‌های ثبت‌شده می‌آیند و برای انتخاب تمرین به کار می‌روند
(ADR-012).

**زمان‌بندی:** با تأیید شاگرد، مرور سریع، آزمون کامل بانک فعلی و تحلیل کارنامه با
تمرین هدفمند در هر دور قرار می‌گیرند و مرور فاصله‌دار روزانه ادامه دارد. روز پیش
از کانکور به مرور آرام فرمول‌ها، نکات کلیدی و فلش‌کارت‌ها اختصاص دارد. تکمیل دست‌کم
۸۰ درصد وظیفه‌های مطالعهٔ دور اول نصاب می‌تواند پیش از ماه آخر پیشنهاد نخستین
آزمون کامل را نشان دهد.

**ذخیره‌سازی:** فعال‌سازی یا به‌روزرسانی با یک تراکنش Dexie v3 انجام می‌شود.
وظیفه‌های انجام‌شده و تاریخچه حفظ می‌شوند و وظیفه‌های در انتظار در بازهٔ جایگزین
با دلیل به وضعیت `rescheduled` می‌روند. دورهای تیک‌خورده در هدف تازه حساب می‌شوند.
هر نسخهٔ وظیفه شناسهٔ جدا دارد. پشتیبان JSON نسخهٔ ۲ سه نوع مرور تازه را می‌پذیرد
و بازیابی نسخهٔ ۱ همچنان پشتیبانی می‌شود (ADR-018، ADR-025).

---

## ADR-028 — رابط آفلاین دری و پشتو و تقسیم بستهٔ PWA
**وضعیت:** پذیرفته‌شده

**تصمیم:** رابط با واژه‌نامه‌های تایپ‌شدهٔ `fa-AF` و `ps-AF` و APIهای بومی مرورگر
محلی‌سازی می‌شود. هدر و تنظیمات یک ترجیح زبان در `localStorage` دارند. هر دو زبان
راست‌به‌چپ‌اند و از وزیرمتن محلی استفاده می‌کنند. ترجمه فقط در نمایش انجام می‌شود و
شناسه‌های اصلی مضمون، نصاب، رشته و داده‌های IndexedDB، JSON و پشتیبان ثابت می‌مانند.

**بیلد:** Rollup با `manualChunks` کد React، Dexie، بانک سؤالات، داده‌های مرجع و
واژه‌نامه‌ها را به قطعه‌های جدا تقسیم می‌کند. Workbox قطعه‌های ورودی و مسیرهای
تنبل‌بارگذاری‌شونده و دارایی‌های محلی را پیش‌ذخیره می‌کند. بیلد تک‌فایلهٔ Artifact
از پیکربندی جداگانهٔ خودش استفاده می‌کند.

**دلیل:** هر دو زبان پس از نخستین بارگذاری بدون اینترنت در دسترس‌اند. تقسیم بستهٔ
تولید، هشدار اندازهٔ قطعه را برطرف می‌کند بدون این‌که صفحه‌ها به اینترنت وابسته شوند.

---

## ADR-029 — «ستاره‌های ما» با رضایت صریح و آمار عمومی ۱۴۰۵
**وضعیت:** پذیرفته‌شده

**تصمیم:** مسیر `/stars` در هر دو زبان، آمار رسمی کانکور عمومی ۱۴۰۵ و مقایسهٔ
تاریخی بازه‌های نمره را با توضیح سهمیه‌های ولایتی و نبود تضمین قبولی نشان می‌دهد.
تا دریافت داستان واقعی با رضایت صریح، فهرست داستان‌ها خالی است. این ارقام پیش‌بینی
نتیجهٔ شاگرد یا مدرک اثرگذاری اپ نیستند (ADR-012).

**نشر:** فقط متن، نام نمایشی، مشخصات نتیجه و تصویر محلیِ مورد رضایت وارد فهرست
عمومی می‌شود. سند اصلی رضایت بیرون از مخزن عمومی نگه‌داری می‌شود. اعتبارسنج
تاریخ رضایت، درخواست حذف، محدودهٔ نمره، معلومات تماس و مسیر تصویر را بررسی می‌کند.
بیلد تولید در صورت وجود رکورد نامعتبر متوقف می‌شود. تصویر باید در مسیر محلی
`public/` با پسوند کوچک و قابل پیش‌ذخیره باشد.

**حذف:** با درخواست شاگرد، رکورد و تصویرش فوراً از فهرست و دارایی‌های انتشار
برداشته می‌شود و نسخهٔ تازه منتشر می‌شود. نسخه‌های آفلاین در اتصال بعدی به‌روز
می‌شوند. از پیش نمی‌توان نسخه‌ای را که کسی ذخیره یا کپی کرده، از راه دور پاک کرد.

---

## ADR-030 — بسته‌های آفلاین مضمون و بانک صفحه‌بندی‌شده

**وضعیت:** پذیرفته و پیاده‌سازی شده در Sprint F

**تصمیم:** بسته‌های هر مضمون در `public/packs/` به قطعه‌های کوچک تقسیم و در
`manifest.json` معرفی می‌شوند. شاگرد هر بسته را به انتخاب خود دانلود می‌کند.
Workbox با `globIgnores: ['packs/**']` فایل‌های بسته و فهرست آن‌ها را از
پیش‌ذخیرهٔ اولین بازدید کنار می‌گذارد. بستهٔ اصلی همچنان همراه اپ است.

**ذخیره‌سازی:** Dexie v4 جدول `installedPacks` و ایندکس مالکیت `packId` و
ایندکس‌های مرکب مضمون–سختی و مضمون–گرهٔ نصاب را می‌افزاید. مهاجرت سؤال‌های
قبلی را به بستهٔ اصلی نسبت می‌دهد. Seed و نصب یا به‌روزرسانی بسته، در یک
تراکنش و در دسته‌های ۵۰۰ ردیفی، فقط محتوای همان بسته را جایگزین می‌کنند.
حذف بستهٔ فرعی، کارنامه، پاسخ‌ها و کارت‌های مرور را حفظ می‌کند. جزئیات سؤال
پس از نصب دوبارهٔ بسته در دسترس می‌شود. آزمون نیمه‌کاره‌ای که به بستهٔ حذف‌شده
نیاز دارد، تا نصب مجدد حفظ می‌شود و کارنامهٔ ناقص ثبت نمی‌کند.

**پرس‌وجو:** بانک ۲۰ سؤال در هر صفحه نشان می‌دهد. فیلترهای ایندکس‌شده پیش از
جست‌وجوی متن اعمال می‌شوند و شمار و مباحث به کمک ایندکس خوانده می‌شوند.
تمرین و آزمون روی شناسه‌های مطابق نمونه‌گیری می‌کنند و فقط ردیف‌های برگزیده را
می‌خوانند. آزمون کامل از مضامین موجود به‌صورت متوازن تا ۱۶۰ سؤال می‌گیرد و
سقف آزمون سفارشی هم ۱۶۰ است. این روش برای رشد بانک به ده‌ها هزار سؤال طراحی
شده است. جست‌وجوی آزاد متن همچنان روی رکوردهای منطبق با فیلتر پیمایش می‌کند.

---

## ADR-031 — دروازهٔ چهارم ادغام و قطعه‌بندی بسته‌ها

**وضعیت:** پذیرفته و پیاده‌سازی شده در Sprint F

**تصمیم:** `merge-batch.mjs` متن سؤال را با یکسان‌سازی گونه‌های حرف، ارقام،
نشانه‌ها و فاصله‌های دری/عربی برای مقایسه آماده می‌کند. در هر مضمون، متن
نرمال‌شدهٔ یکسان رد می‌شود. برای متن‌های دست‌کم چهارواژه‌ای، شباهت جاکارد
مجموعهٔ واژه‌ها با آستانهٔ ۰٫۸۸ بررسی می‌شود. گزارش رد شناسهٔ سؤال موجود را
نشان می‌دهد. `--allow-similar` استثنای دستی برای شباهت متن است. بررسی شناسه،
کیفیت سؤال و نگاشت نصاب همچنان اجرا می‌شود.

**انتشار:** `node scripts/shard-packs.mjs` فایل‌های `content/packs/<subject>.json`
را با دروازه‌های ادغام در برابر بانک اصلی و ردیف‌های سایر بسته‌ها بررسی می‌کند.
سپس فایل‌های حداکثر هزارسؤالی و فهرست دارای نسخه، شمار و اندازهٔ هر قطعه را
در `public/packs/` می‌سازد.

---

## ADR-032 — اجماع کور دو پاس و کارخانهٔ ویژهٔ توسعه

**وضعیت:** پذیرفته و پیاده‌سازی شده در Sprint G

**تصمیم:** در چت نخست Gemini، فورم و PDF کتاب وزارت معارف برای استخراج و حل
سؤال استفاده می‌شوند. کارخانه شناسه، مضمون، متن سؤال و گزینه‌ها را برای
ممیزی کور جدا می‌کند. در چت تازه، داور فقط با همان PDF سؤال‌ها را از نو حل
می‌کند. هر پاس نقل‌قول عین کتاب و شمارهٔ صفحه را همراه پاسخ می‌دهد.

**داوری و نشر:** اعتماد بالا در هر دو پاس، شاهد کافی، عبور از دروازه‌های
۱ تا ۴ و توافق دو پاسخ لازم است. کلید چاپی، اگر باشد، باید با هر دو پاسخ
هم‌خوان باشد. پذیرش اجماع دوگانهٔ بدون کلید برای هر بچ قابل غیرفعال‌کردن است.
تضاد، ابهام و نبود شاهد خودکار قرنطین می‌شوند. پیش‌نمایش فقط برای خواندن است.
انتشار از گزارش ذخیره‌شده انجام می‌شود، دروازه‌ها را در برابر بانک و بسته‌های
موجود دوباره بررسی می‌کند و تنها فیلدهای معیار سؤال را به بسته می‌افزاید.
ابزار محلی هم‌رأیی و ساختار شاهد را می‌سنجد. اعتبار نقل و استقلال دو پاسخ به
اجرای درست دو چت وابسته است.

**مرز توسعه:** مسیر `#/dev-factory` و نشان هدر تنها در توسعه فعال‌اند و صفحه
با بارگذاری تنبل باز می‌شود. میان‌افزار Vite روی اتصال محلی، نام امن گزارش و
درخواست هم‌مبدأ را بررسی می‌کند. بیلد تولید صفحه، مسیر و میان‌افزار کارخانه
را در بر ندارد.

**دلیل:** مالک مخزن مجبور به حدس‌زدن درستی علمی سؤال نیست. قواعد یکسان در CLI
و کنسول اعمال می‌شوند تا ردهای فنی و قرنطین از بسته‌های شاگردان جدا بمانند.

---

## ADR-033 — Unified Question Store with First-Class `source_type` Separation — Topic Banks and Past Kankor Exam Forms

**وضعیت:** پذیرفته و پیاده‌سازی شده

**تصمیم.** سؤال‌های بانک موضوعی (`bank`) و فورم‌های واقعی سال‌های گذشته
(`kankor_form`) در جدول مشترک `questions` ذخیره می‌شوند. Dexie v5 رکوردهای قدیمی
را با `bank` نشان‌گذاری می‌کند و برای نوع منبع، شناسهٔ فورم و سال آزمون ایندکس دارد.
اجماع کارخانه و بسته‌بندی، مشخصات فورم را حفظ می‌کنند. دروازهٔ چهارم متن تکراری را
در هر دو نوع منبع رد می‌کند. شناسهٔ فورم پایدار است و شمارهٔ چاپی سؤال ترتیب دفترچه
را نگه می‌دارد.

**نمایش و تمرین.** `#/forms` تنها از سؤال‌های تأییدشدهٔ نصب‌شده روی دستگاه فهرست
می‌سازد. وقتی فورمی نصب نشده باشد، شاگرد به بسته‌های آفلاین و بانک سؤالات دسترسی دارد.
بانک نوع منبع را فیلتر می‌کند و تمرین فورم از همان نمای بانک با شناسهٔ فورم محدود می‌شود.

**آزمون و کارنامه.** آزمون فورم تا ۱۶۰ سؤال را به ترتیب دفترچه و با نسبت ۱۸۰ دقیقه
به ۱۶۰ سؤال اجرا می‌کند. شناسه و عنوان فورم در طرح آزمون ذخیره می‌شوند تا هنگام ادامهٔ
آزمون، گزارش و بازیابی پشتیبان در دسترس بمانند.

---

## ADR-034 — Capacitor Android Packaging and Automated GitHub Actions APK Delivery

**وضعیت:** پذیرفته و پیاده‌سازی شده

**بسته‌بندی.** پروژهٔ Capacitor 7 با شناسهٔ `af.kankor.prep` و نام «کانکور»
بیلد `--mode android` با مسیر نسبی `./` را از `dist/` همگام می‌کند. WebView
فایل‌های محلی، فونت‌ها و بسته‌های آفلاین مضمون را با `https://localhost/` می‌خواند.
ثبت Service Worker در WebView غیرفعال است. بیلد PWA وب همچنان Workbox را با
مسیر GitHub Pages و استثنای پیش‌ذخیرهٔ `packs/**` به‌کار می‌برد.

**رفتار اندروید.** دکمهٔ بازگشت سخت‌افزاری در مسیرهای دارای تاریخچه یک صفحه عقب
می‌رود و در خانه یا بدون تاریخچه از اپ بیرون می‌آید. رابط راست‌به‌چپ و فاصلهٔ
امن نوارهای سیستم را رعایت می‌کند. آیکن و صفحهٔ آغاز از طرح موجود کانکور ساخته شده‌اند.

**تحویل.** گردش کار `Build Android APK` با Node.js 20، Temurin JDK 21، Gradle
Wrapper 8.11.1، AGP 8.7.2 و Android SDK 35 پس از تست‌ها و بررسی خروجی بومی
APK آزمایشی را برای برنچ‌ها می‌سازد. تگ‌های نسخهٔ `v*` وجود چهار راز امضا را
پیش از بیلد می‌سنجند. پس از تأیید امضا، کار مستقل نشر فایل‌های `kankor.apk`
و `kankor-<tag>.apk` را در GitHub Releases قرار می‌دهد. اجرای دستی در یک برنچ
می‌تواند APK امضاشده را به بخش آرتیفکت‌ها اضافه کند. آرتیفکت‌ها ۳۰ روز در دسترس‌اند.

**دلیل.** وب و اندروید یک مخزن سؤال و یک رابط دارند. افزودن بسته‌های تأییدشده
در گردش کار موجود محتوا انجام می‌شود و در بیلد بعدی اندروید همراه خود اپ می‌آید.

---

## ADR-035 — Apple-Premium Forest Green Paper & Glass Design System

**Status.** Accepted and implemented through Apple-Premium Redesign Pass 4.

**Design.** The shared CSS tokens use a warm paper canvas and deep forest green in
light mode, with matte charcoal and sage in dark mode. Neutral ink marks an
ungraded answer. Correct, incorrect, and flagged states have distinct treatments
with a mark or label. The app uses locally bundled Vazirmatn, logical RTL
properties, flat surfaces, and hairline borders.

**Navigation.** The wordmark, language switch, and theme switch sit in the slim
header. Wider screens show text navigation in the header. Narrow screens show
Home, Bank, Forms, and Settings in a safe-area-aware bottom bar. The study pages
hide navigation while a question is active and restore it on exit. The Home
action resumes an active timed session first, then starts due review or opens a
Bank question. The shortcut list retains access to the Bank, Forms, Exam,
Planner and Stats. Stats uses submitted exam answers for studied totals and
accuracy and links to recent reports.

**Reason.** Clear text, restrained feedback, and predictable touch targets support
long study sessions on small Android screens. A permanent menu during a study
session consumes space needed for the question and its explanations.


**Focused study.** The exam and practice use a reading column, compact counter
and a safe-area-aware bottom dock. Timed exams retain their running deadline
when leaving to resume later. In RTL, the left arrow goes to the next question
and the right arrow goes back. Number keys select answers, F marks a question
and M opens the timed exam map. The map uses an eight-column RTL modal sheet
with answered, unanswered and flagged states, direct jumps, focus restoration
and dismissal by Escape, backdrop or Android Back.

**Explanations.** Revealing an answer immediately shows the correct reasoning
and a separate explanation for the selected wrong option. Other available
wrong reasons open behind a disclosure button. The report opens each question
individually and uses the same explanation component and review actions.

**Study surfaces.** Reading material sits on solid paper or graphite. The
navigation capsule, scrolled header, focused study bar and floating thumb dock
use translucent controls with an opaque accessibility fallback. Only the active
shell is visible. Grouped lists use 16 px corners and inset dividers, answer
rows use 12 px corners around 8 px markers, and the dock and RTL question sheet
use 24 px corners. Home prioritizes the current session, due review and new
practice in that order. The report shares the practice explanation disclosure.

**Pass 3 motion architecture.** CSS tokens set 100 ms presses, 150 ms state
feedback, 170 ms RTL question turns, 190 ms disclosures and explanation entrances,
and 140 ms opacity-only route entrances. Study and pack progress fills use
right-anchored `scaleX`. The map enters in 260 ms and exits in 190 ms while the
native dialog retains focus. Its trigger regains focus on close, and timer ticks
skip rendering the map. A title intersection observer triggers the sticky
header’s opacity crossfade without changing its dimensions. Study turns preserve
the current scroll position while the question is visible and return to the
reading start after scrolling past it. Motion uses transform and opacity, with
brief color and border feedback and grid rows for the explanation disclosure.
Reduced motion applies state changes immediately. Reduced transparency gives
floating surfaces and the modal backdrop solid theme colors.

**Pass 4 native chrome and confirmation.** The theme controller updates the web
theme-color and the Android status bar through the Capacitor 7 Status Bar plugin.
Android resources give the forest-green graduation cap a paper or charcoal
launch canvas, and the HTML applies the saved theme before the first app paint.
Guarded Capacitor Haptics calls provide light feedback for selections and exam
submission. Critical actions share the native dialog sheet and its motion,
focus restoration, Escape, backdrop and Android Back behavior. Exam submission
shows the unanswered count and still submits automatically at the deadline.

**Pass 4 reading and first run.** The saved small, medium and large choices
scale stems, answer text and explanation copy by 0.92, 1 and 1.14. A compact
study-header control uses the same preference as Settings. Home and Stats show
an accuracy dash until answers exist. Stats and Report use thin subject bars,
and new learners can start a study session from Stats or Planner.

## ADR-036 — Safe SVG question diagrams and offline error reports

**Status.** Implemented in Stage 2A.

**Diagram format.** A question may have a `diagram` with `kind: 'svg'`,
UTF-8 `svg` markup up to 32 KiB, a required localized `alt`, an optional
localized `caption`, and optional `placement` (`above-stem` or the default
`below-stem`). The question, pack manifest, and progress backup versions stay
compatible with previously published content.

**Validation and rendering.** The dependency-free parser in
`src/lib/sanitizeSvg.mjs` serves batch ingestion, factory normalization,
pack sharding, and pack installation. These paths reject invalid diagrams
before writing. The parser accepts an explicit geometry and presentation
allowlist, validates attribute values, limits markup size and nesting, and
requires a positive viewBox or dimensions. It blocks unapproved subtrees,
event handlers, CSS, links, network resources, and URI-bearing attributes.
Paint and marker references can address matching definitions inside the
same SVG. `QuestionDiagram` renders the sanitized tree as React SVG elements,
isolates IDs and internal references per instance, and uses an LTR figure
with an RTL caption and an accessible native zoom dialog.

**Local reports.** Dexie v6 adds only `questionReports`. A write transaction
deduplicates pending reports by question and reason. Each report stores the
question and available pack/source identifiers, a reason, up to 300
characters of notes, the app package and bank versions, and ISO timestamps.
Practice, review, and expanded exam results can create reports. Settings
exports or copies pending reports separately from progress backup v2.
Progress backup and reset operate on their existing progress stores.

**Optional delivery.** A nonempty build-time `VITE_REPORT_ENDPOINT` exposes
the manual Settings send action. It POSTs the same JSON envelope used by
export (`schemaVersion: 1`, `exportedAt`, `reports`). A 2xx response
acknowledges the whole batch. Only those pending rows receive a sent status
and `sentAt`. Failed requests leave the local rows available for retry. A
server that receives a batch whose acknowledgment is lost can see the same
report again. The clear action removes sent rows only.

## ADR-037 — Verified CDN packs and offline pack sharing

**Status.** Implemented in Stage 2B.

**Catalog and payload.** Manifest schema 1 adds `sha256` (64 lowercase hex
characters) and `byteSize` (exact UTF-8 bytes) to every published shard entry.
`sizeBytes` retains the same value for older readers. The sharder hashes the
published JSON array bytes, including its final newline. The runtime verifies
byte length and SHA-256 before parsing and installing. Production requires both
fields. A local fixture can explicitly opt into reading entries without either
field. The shared digest uses Web Crypto when available and a zero-dependency
JavaScript SHA-256 fallback otherwise.

**Delivery.** The optional build variable `VITE_PACKS_BASE_URL` points to the
directory containing `manifest.json` and the shards. The manifest retains
app-relative `packs/…` paths. The runtime maps them under that directory, applies
an eight-second remote timeout to the request and its body, and falls back to
`./packs/` on offline or unavailable responses. The catalog reports its source.
Successfully retrieved content with invalid schema or integrity fails before
installation. If a remote shard becomes unreachable, fallback bytes must match
the selected remote manifest entry. Serve unmodified bytes over HTTPS in
production and allow the app origin via CORS. SHA-256 verifies agreement with
the configured catalog. The catalog itself relies on the configured origin's trust.

**Atomic replacement.** Content, curriculum, source metadata, options, and
ADR-036 SVG validation precede writes. Version comparison, replacement of only
that pack's owned rows, chunked writes, and the installed metadata change run
in one IndexedDB transaction. A conflict or failed write rolls back the entire
replacement. Dexie v6, the base bank, and JSON progress backup v2 retain their
existing schemas. Installed subject records can carry optional bilingual titles
and shard order for sharing.

**Slim APK.** `KANKOR_SLIM_PACKS=1 npm run cap:sync` excludes copied pack payloads
from Android assets and retains `packs/manifest.json`, the core bank, and the
app assets. Use `VITE_PACKS_BASE_URL` for downloads in that build. Import from a
peer file works offline. The default Android build still bundles the published
shards. Web builds and the Workbox exclusion for `packs/**` stay the same.

**Portable format.** Pack Manager exports installed subject packs as UTF-8
`<packId>-v<version>.kankorpack` files with `format: 'kankor-pack'`,
`formatVersion: 1`, UTC `exportedAt`, subject-pack metadata, and the installed
questions. The portable checksum covers compact JSON of the questions array.
Object keys are sorted recursively during serialization and array order is
preserved. The checksum excludes the envelope and local ownership is assigned
on import. Files contain subject content and exclude learner progress. The
built-in core bank is managed by its seeder. Import checks the envelope, hash,
and questions before a transaction. Matching and older versions return distinct
statuses, and callers can explicitly set `force: true` to replace them. The UI
uses Web Share when a browser accepts the File and downloads it otherwise.

## ADR-038 — Resumable blind factory execution and human quarantine review

**Status.** Implemented in Stage 3.

**API execution.** The Node CLI uses native fetch and JSON responses. It reads
`GEMINI_API_KEY`, independent `GEMINI_PASS1_MODEL` and `GEMINI_PASS2_MODEL`,
and optional `GEMINI_API_BASE_URL` from the process or ignored `.env.local`.
The key goes in the request header. Each question is an independent request.
The worker pool paces request starts and retries transient failures with bounded
exponential backoff and jitter. Dry runs plan work locally. The manual
`blind` and `verify` commands keep their existing interface.

**Blindness and evidence.** The API and Batch requests use the same manual
blind builder. It projects the ID, subject, stem, and four option texts.
Only the supplied independent textbook excerpt or PDF accompanies the prompt.
Without that reference, the API adapter marks results as low-confidence and
ambiguous. For text references, an unsupported quote also downgrades a
high-confidence result. PDF citations still rely on the returned evidence
and the existing consensus gate. Automated acceptance still requires agreement
and the existing structural, duplicate, and curriculum checks.

**Resumption and Batch.** Successful, validated results are appended to
`<out>.checkpoint.jsonl`. Its header fingerprints the requests, model, and
API base. A resume reuses matching entries and handles an incomplete final
line. It saves results in input order once every item succeeds. The
`<out>.run.json` report records completion, retries, token usage when returned,
and elapsed time. The Batch export emits request JSONL with keys bound to the
blind payload and textbook. Import checks those keys, the full response set,
and the blind response schema before writing the Pass 2 array. Users submit
the JSONL to Gemini separately.

**Review and publication.** New quarantine records include the canonical
candidate and available independent reasoning. Older reports can recover
the candidate and reasons from the original passes. Explicit human decisions
are appended in `content/factory/resolved-quarantine/` with the report digest,
original evidence, timestamp, note, and proposed edits. Changing the correct
answer requires updated explanation fields and an explicit consistency check.
The latest decision determines whether a row can be promoted. Publication
revalidates canonical fields, SVGs, and duplicate ownership through the existing
ingestion path. The original automated decision and its report remain part of
the audit trail. The bridge and quarantine UI are development-only.

## ADR-039 — Diagnostic readiness, exam timing, and lightweight scratch work

**Status.** Implemented in Stage 4.

**Quick diagnostic.** A distinct `diagnostic` exam mode samples up to 16
verified questions across the installed bank and packs. Mathematics, natural
sciences, social sciences, and languages receive equal shares where there is
coverage. Unfilled slots are redistributed among available groups, rotating
through the subjects in each group. Home offers a dismissible first-exam entry.
Exam Setup keeps the preset available for retakes. Home and Report show tested
group and subject accuracy and up to three study priorities, with direct
practice and Goal setup links. Results describe practice readiness. The Planner's
historical cutoff reference retains its separate disclaimer.

**Pace and persistence.** The active session accumulates visible solving
milliseconds across visits. Hidden time and time away from a paused exam are
excluded from the samples. Scratch work counts as solving time, and the exam's
real-time deadline continues to govern submission. The optional millisecond
map and answer fields fit Dexie v6 and JSON backup v2. Historical positive
second-based samples remain usable. Diagnostic answers also snapshot the topic.
The report compares measured pace with configured time divided by the question
count, displays the number of timed questions and per-subject pace/accuracy,
and opens each of the three slowest available questions directly in review.
Accuracy below 60% combines with pace above target for a time-sink or below
40% of target for a rushed result.

**Scratchpad and rendering.** The existing modal sheet hosts a DPR-scaled
pointer canvas with bounded vector strokes in memory per active attempt and
question. Undo, clear, eraser, theme inks, dismissal, and focus restoration are
local. Exam completion, replacement, discard, and progress reset release the
scratch notebook. Countdown state lives inside the timer component. The
question map memoizes group derivation and individual tiles. Bank search
debounces input for 180 ms, collects text-match counts and page results in one
cursor pass, and renders at most 20 rows per page. Stage 4 adds no runtime
dependencies or database migration.

## ADR-040 — Download distribution, weekly challenge, and mobile release checks

**Status.** Implemented in Stage 5.

**Distribution.** The standalone Dari/Pashto `public/download.html` uses
inline CSS and JavaScript. It links to the stable signed APK filename and the
relative web app root. Vite copies it byte-for-byte into the web and Android
assets. It stays outside Workbox precache and the navigation fallback, so the
app shell does not intercept its URL. Settings captures Chromium's browser
install event from startup and offers a Safari Home Screen hint. Native
Capacitor and standalone sessions suppress web install prompts. Sharing uses
the Web Share API, clipboard, or selectable text. Native or local contexts
use the public Pages URL for invitations.

**Weekly editions.** ISO weeks roll over on Monday at Kabul midnight. Each
edition uses the verified base bank, sorted by stable ID, and seeds Mulberry32
from `kankor-weekly-${weekId}`. Up to 20 questions share slots equally among
available subject groups with redistribution and rotation through subjects
when a group runs short. Selection and order are identical within a base-bank
release. Installed packs do not enter the pool or supply questions for grading
and review. The optional `challengeId` is stored on the active exam and attempt,
with `mode: 'weekly'` on the existing index. The latest result represents each
week, and repeats count once toward a streak. Dexie remains v6 and backups
remain at schema 2.

**Result cards and CI.** The 1080 × 1350 RTL PNG is generated locally with the
bundled font. Only localized exam type, edition, score, timing, a known subject
label and the public download URL are included. Form titles, record IDs, and
personal information are excluded. Compatible browsers share the PNG as a
file. Others download it and can copy the summary. Playwright is a development
dependency. The 320 px Chromium job tests the production build on PRs and
pushes to `main` and the working branch. Deployment uses the same artifact after
the unit tests, build, and smoke tests pass. Android continues to check the
packaged assets and signed-release inputs separately.

## ADR-041 — First launch, Today’s Mission, and daily study progress

**Status.** Implemented in Stage UX-1.

**First launch.** Home checks local progress before showing the Dari/Pashto
welcome. An existing attempt, active exam, review card, saved or draft plan, or
practice history bypasses it. Language changes apply immediately. Each of the
three steps offers Skip. The habit step offers four daily question targets and
an optional link to the existing goal setup. The last step offers the quick
diagnostic or Home. Language, welcome completion, and the 10/15/20/30-question
target use device preferences. The default target is 15. The planner retains
the historical cutoff disclaimer.

**Home priority.** The pure selector chooses one primary action in this
order: resume the unfinished exam, review due SM-2 cards, open today’s first
pending plan task, start an undismissed first diagnostic, or practice. Practice
uses the remaining question target and offers ten questions after it is met.
The compact ring and streak lead the Home layout. The weekly challenge, Forms,
readiness map, goal, shortcuts, and study statistics use secondary styling.

**Daily activity.** Completed exams contribute their answered questions on
the local date of the saved completion timestamp. Bank practice contributes
one count per accepted answer in a session. SM-2 contributes one when the
review grade is saved, in the same transaction. New practice and review
counts are stored by local date in the existing Dexie `meta` table. A streak
requires one answer per day and is shown as pending for today if it ends
yesterday. Dates roll over at local midnight. Earlier versions did not keep
daily practice and graded review history, so only existing exam history
can supply counts for that period.

**Backup and release.** Dexie stays at v6. Backup v2 optionally contains
`studyActivity`, a list of dated counts, when practice or review activity
exists. Older v1 and v2 backups remain readable. Restoring or clearing
progress replaces those counts without changing bank metadata or device
preferences. The 320 px production smoke suite covers onboarding and a full
practice session, including persisted goal progress after reload.

## ADR-042 — Focused study controls and warm paper

**Status.** Implemented in Stage UX-2.

**Option elimination.** Each interactive exam or practice choice has a separate
44 px strike control. Striking a selected exam choice clears the saved answer.
Selecting a struck choice restores it and selects it. Graded practice
answers are locked, and review and report explanations are preserved.
Marks are held in memory per question for the active attempt or practice
run. Finishing, discarding, replacing, or restoring an exam clears those
marks. The marks are excluded from IndexedDB and backups.

**Countdown.** The chip remembers the learner’s visibility preference
locally. Its isolated component still reads the absolute deadline each
second. Only a concealed timer on an exam longer than the respective
milestone issues the 30, 10, and 5 minute reminders. A short live-region
notice is deduplicated per attempt across remounts and reloads in the same
tab. The final minute shows a steady warning and the actual time.
Per-question timing and the 160-question map stay outside countdown state.

**Theme and navigation.** Sepia extends the ADR-035 paper-and-glass tokens
with warm surfaces, espresso ink, and forest-green accents. The launch
page applies the stored theme before paint. Diagram ink and scratchpad
colors inherit the palette, and native status-bar contrast follows
the Sepia surface. Backup v2 accepts optional `preferences.theme`. Older
backups without a theme import without overwriting the device’s theme.
Dexie remains at v6.

Touch navigation is enabled by default and is configurable in Settings.
RTL swipes right for Next and left for Previous, with the directions
reversed under LTR. The stage requires at least 56 px of horizontal travel
and horizontal movement strictly above 1.5 times the vertical movement.
The handlers ignore modal sheets, controls, horizontal overflow, text
selection, cancelled gestures, and multi-touch. They use the existing
question transition and preserve practice answer locks and the exam’s
explicit submission step.

## ADR-043 — Retry, review previews, and saved questions

**Status.** Implemented in Stage UX-3.

**Retry.** Report offers one-tap practice for wrong and unanswered questions.
The shared selector preserves exam order, deduplicates IDs, and ignores
questions no longer available. A perfect result has a completion badge.
The retry link carries the saved attempt ID and opens the same immediate-
feedback practice component as Bank. It leaves any active timed exam intact.

**Review.** Every supported rating previews the result of the same SM-2
scheduler that writes the card. Dari and Pashto labels use local numerals and
only use whole weeks where they equal the scheduled day count. Grading rejects
a stale preview when another session has updated the same card and reloads the
due queue.

**Storage.** Dexie v7 adds the `questionBookmarks` store with question ID,
numeric bookmark state, and an update-time index. Transactional edits preserve
the bookmark or trimmed note independently and delete rows when both are
empty. Notes are limited to 280 characters. Backup v2 optionally includes the
records and a card's most recent mistake timestamp. Older backups still
import, with an empty saved collection when that field is absent. Saved
questions and notes are available in Bank, practice, review, and expanded
report rows. The timed exam surface is unchanged.

**Bank filters.** Saved uses bookmarked and note-only rows. Recent Mistakes
merges incorrect answers from the last 30 days of exams with cards currently
marked as failed, newest first. Correct, unanswered, and manual-only rows
do not qualify as mistakes. Older quality-0, zero-interval cards predate
the mistake marker and cannot distinguish a manual add from a practice
mistake. The indexed candidate sets are resolved in bounded batches and
compose with subject, topic, source, difficulty, and debounced search.
The visible page remains capped at 20 rows.

## ADR-044 — Android Back, safe areas, and final interaction polish

**Status.** Implemented in Stage UX-4. UX-1 through UX-4 are complete.

**Back order.** The installed Capacitor App plugin forwards Android Back to
the same browser-safe event used by the tests. The controller closes the
last registered sheet first. Without a sheet, a running exam opens the save
confirmation. Save and exit flushes queued writes and commits the latest
answers, position, flags, and question timings before navigating Home. A
failed save keeps the learner in the exam. The exam deadline keeps running,
and browser unload warns only while the current snapshot differs from the
last successful save. Other routes use in-app history or fall back to Home.
At Home, only a second press within two seconds requests native exit.

**Layout and motion.** Shared safe-area variables keep the shell, study bars,
sheets, diagram, scratchpad, and toast clear of device edges. Existing
Capacitor Android 15 margin handling consumes system insets in the native layer
where needed. CSS uses the insets available to the viewport. Existing pinch
zoom stays enabled. Navigation and study controls retain 44 px hit areas,
visible focus and no tap flash. Modal scroll areas contain overscroll.
The press, sheet, toast, and arrival effects use opacity or transforms.
The reduced-motion query disables animation and transition durations without
changing the functional progress indicators or dismissal behavior.

**Empty states and compatibility.** Forms, Review, Bank, Stats, and Plan
share an accessible card with a real next action and Dari/Pashto copy. Bank
covers empty search, Saved, and Recent Mistakes separately. Dexie remains
at v7, backup JSON at v2, and runtime dependencies are unchanged.

## ADR-045 — Optical RTL type, subject emblems, and stable loading geometry

**Status.** Implemented in Stage UX-5.

**Typography.** Local Vazirmatn provides real OpenType tabular glyphs for
Dari and Pashto digits. The numeric utility enables `tnum` alongside the existing
`ss01` shaping. The countdown reserves inline space as formatted lengths change.
Its state still stays within the countdown component. Question reading uses
generous leading and word spacing, with baseline-aligned BiDi formula spans
that can wrap. The two explanation styles and their content stay distinct.

**Subject identity.** The visual registry covers the ten canonical curriculum
IDs and has a neutral open-book fallback. It supplies geometric SVG paths and
points badges at calibrated Light, Dark, and Sepia ink/tint pairs. The emblems
are decorative; localized subject names carry the meaning. The palettes meet
WCAG AA for the tested pill and plain paper backgrounds.

**Paper depth.** Cards, controls, and sheets share theme-specific ambient and
contact shadows. Dark surfaces use a light inner edge, and Sepia uses warm
shadow tones. One static SVG data tile on `html` adds a faint grain under the
application. Child cards have no texture layer and shadows stay static.

**Loading geometry.** Home, Bank, Stats, and Report show localized busy states
while their IndexedDB reads are pending. Placeholders reuse the real ring,
mission, card, and KPI dimensions. The skeleton sweep animates only a transform
and stays static under reduced motion. The Bank still renders at most one page
and the pending list occupies a full page until the actual result count is known.
The 320 px smoke test holds and releases a real database open callback and checks
the measured loading-to-content geometry. The database, backup, bank version,
and runtime dependencies stay at their existing versions.

## ADR-046 — Native feedback, touch-driven study, and synthesized audio

**Status.** Implemented in Stage UX-6.

**Haptics.** MainActivity registers a local Capacitor plugin for six named
cues. It posts to the WebView's UI thread and uses Android system haptic
effects. Confirm and reject use API 30 effects with older-device fallbacks.
The named plugin extends Capacitor's bridge and keeps its hardware Back
lifecycle intact. The browser uses short vibration pulses when supported and
permitted. Haptics default to enabled and use the existing Android permissions.

**Gestures.** The RTL swipe stage locks on clear horizontal intent and tracks
one finger per frame. It dampens pulls at either boundary to 35% and ticks on
crossing the 56 px threshold in either direction. On release, a committed card
exits before the next card enters. An uncommitted card returns to rest. The
sheet grabber and downward pulls at the top of scrollable content track the
finger and fade the backdrop. Release at 88 px or after a short, fast pull
uses the same close and focus-restoration path as Back and Escape. Reduced
motion keeps the gesture actions and removes live displacement.

**Audio and progress.** Sound defaults to off. A user action may initialize
or resume Web Audio and prepare low-gain oscillator cues. A successful save
can play a prepared cue without creating a context in a data effect. Practice
and Review count a daily target crossing in the progress transaction, so
Home reloads and backup restores stay quiet. Automatic exam expiry does not
start Web Audio. No audio assets, runtime packages, storage versions, or bank
versions change. Backup v2 accepts older payloads and restores missing
feedback preferences to haptics on and sound off.

## ADR-047 — Mistake reflection, study charts, and adaptive coaching

**Status.** Implemented in Stage UX-7.

**Reflections.** A wrong answer in Report or Bank practice offers four
single-tap causes. The learner can replace a cause or clear it by selecting
it again. Local storage keeps at most 1,000 reflections, one per question ID.
Backup v2 carries the optional records and progress reset clears them. Older
backups restore with an empty reflection set. Recent Mistakes combines saved
reflections with the existing exam and review signals, so an older saved tag
can still be practiced. Cause filtering happens before results are paged and
composes with subject, group, search, and the other Bank filters. A missing
question is skipped until its pack is installed.

**Study charts.** The Stats heatmap combines local practice and review counts
with answered exam questions. Its 12 Afghan weeks start on Saturday, use
Jalali month labels, and distinguish future days from days with zero activity.
The compact cells support tap and keyboard selection. The day buttons also
provide 44 px controls. Group mastery separates exam accuracy from coverage
of distinct installed questions answered in exams. The booklet counts of
43, 42, 39, and 36 provide context. Practice links target the lowest measured
group with an installed question pool, or the leading saved cause. The
stacked bar measures the share of learner-tagged questions.

**Coaching.** The deterministic Stats banner recognizes faster timed answers
with accuracy held, a recurring self-reported cause, or a study streak. It
offers a gentle restart after a break. Pace compares attempts of the same mode
with at least three timed answers each, and a dominant cause requires at least
three tags. The banner gives study guidance within the available data. Dexie,
bank, backup, and runtime dependency versions stay unchanged.

## ADR-048 — Booklet navigation, Afghan keyboard search, and reading comfort

**Status.** Implemented in Stage UX-8.

**Question navigator.** The unified RTL grid remains the default. Booklet
view uses the canonical subject groups and preserves original exam question
numbers. Each section shows answered and total counts, accessible progress,
and a shortcut to its first unanswered question. The filters work in either
view. A distinct diamond and dashed outline identify 50/50 marks alongside
the regular flag. Both layouts remain outside countdown state.

**Search.** Bank and Forms share offline normalization for Dari, Pashto,
and Arabic keyboard variants. Bank retains debouncing and pagination.
Highlight ranges map folded characters back to the original text, including
diacritics and joining characters. React renders the highlights as text in
`mark` elements and preserves the direction of isolated STEM formulas.

**Confidence.** Regular flags and 50/50 marks are independent. The exam save
retains both sets on the completed attempt. Report compares correct answers
with answered questions within each set and shows the total number marked,
including unanswered questions. A question can appear in both sets.
These counts help learners reflect on their own answers.

**Accessibility.** Outdoor contrast sharpens text, borders, icon strokes,
and keyboard focus in Light, Dark, and Sepia. Relaxed spacing gives study
text a line height of 2. Both preferences are applied before paint and
restored through optional backup v2 fields. An app-wide polite live region
announces question changes, option elimination and restoration, and settled
Bank result counts. Dexie v7, backup v2, base bank schema 0.5.0,
`BANK_VERSION = 9`, and runtime dependencies stay unchanged.

## ADR-049 — کالبدشکافی زمان و DNA اشتباهات

**وضعیت.** فاز ۱ تحلیل آفلاین پیاده شد. ADR-036 به نمودارهای SVG و گزارش خطای آفلاین اختصاص دارد.

**تصمیم.** زمان فعال هر سؤال در `questionTimesMs` جمع و هنگام حرکت بین سؤال‌ها، پنهان شدن صفحه و در فواصل ده‌ثانیه‌ای ذخیره می‌شود. وقفهٔ بیشتر از شصت ثانیه حذف می‌شود و زمان از مهلت آزمون عبور نمی‌کند. نقشه‌های قبلی میلی‌ثانیه‌ای و ثانیه‌ای هنگام ادامهٔ آزمون خوانده می‌شوند. در کارنامه، رکورد بی‌پاسخ هم می‌تواند زمان دقیق داشته باشد. دادهٔ قدیمیِ فاقد میلی‌ثانیه برای کالبدشکافی به‌عنوان دادهٔ دقیق محسوب نمی‌شود.

**تحلیل.** سرعت مرجع بر اساس وقت داده‌شده و شمار سؤالات همان آزمون است و حداقل پانزده ثانیه در نظر گرفته می‌شود. آستانهٔ وقت‌گیری، بزرگ‌ترِ نود ثانیه و دو برابر سرعت مرجع است. فهرست وقت‌گیرها فقط پاسخ‌های غلط و بی‌پاسخ را دربر می‌گیرد. شمار پاسخ‌های سریع فقط غلط‌های ثبت‌شده در کمتر از دوازده ثانیه را می‌سنجد. کارنامه از دادهٔ ثبت‌شده برای راهنمایی مطالعه استفاده می‌کند و پیش‌بینی نمرهٔ کانکور ارائه نمی‌کند.

**دلیل و گزینه‌های بررسی‌شده.** ثبت زمان هنگام خروج از سؤال به‌تنهایی وقفهٔ قفل صفحه را از مطالعه جدا نمی‌کند و در خروج ناگهانی آخرین بازه از دست می‌رود. نوشتن دوره‌ای کوتاه، ثبت هنگام تغییر دیدپذیری و حذف شکاف نامتعارف این خطاها را محدود می‌کنند. نگه‌داری یک برچسب به ازای هر سؤال تاریخچهٔ پاسخ‌های تکراری را از بین می‌برد. برچسب اختیاری روی هر پاسخ ثبت می‌شود و با لمس دوباره پاک می‌شود. تمرین و مرور فقط هنگام برچسب‌گذاری یک رکورد جدا در همان جدول می‌سازند. آن‌ها در جمع آزمون‌ها شمارش نمی‌شوند. برچسب‌های پیشین هنوز در آمار و فیلتر بانک قابل خواندن‌اند.

**سازگاری.** هیچ جدول یا شاخص تازه‌ای لازم نیست. Dexie نسخهٔ ۷ و پشتیبان JSON نسخهٔ ۲ می‌مانند. بازیابی هم دادهٔ قدیمی و هم فیلدهای جدید معتبر را می‌پذیرد و پیش از نوشتن، مقدارهای نامعتبر را رد می‌کند. ترتیب هر دو کادر توضیح در نمای سؤال حفظ می‌شود و برچسب‌گذاری بلافاصله بعد از آن‌ها می‌آید.

## ADR-050 — Reconcile published practice data for the web release

The GitHub branch introduced grade browsing, practice reports, and delayed
recall before the prepared PWA work landed. The Bank keeps those entry points
and reuses the shared practice session for answering, grading, and reflection.
A recall keeps its saved selections and resume position across the update.
The practice recap carries the session ID into its question review so a tag
saved while answering can also be edited or cleared there on the same record.

The two development lines used different optional stores at Dexie version 6.
Version 8 includes both recall and question-report stores and preserves the
version 7 bookmarks. Backup v3 includes recalls, bookmarks, study activity,
reading preferences, and the optional timing and reflection fields. Imports
still accept v1 and v2 progress files.

The web build carries the published History v9 shard byte-for-byte. The
manifest adds its checksum and byte count. Unpublished candidates stay
outside this release until they pass reconciliation against v9.

## ADR-051 — شبیه‌ساز پنج انتخاب و رادار بازدهی مطالعه

**وضعیت.** فاز دوم تحلیل آفلاین پیاده شد.

**انتخاب‌ها.** شبیه‌ساز از شناسه‌های پایدار کارت هدف و دادهٔ محلی
نتایج عمومی ۱۴۰۵ استفاده می‌کند. تا پنج انتخاب یکتا با رتبهٔ پیوسته
در جدول `meta` ذخیره می‌شوند. پشتیبان نسخهٔ ۳ این فهرست را به‌صورت
اختیاری حمل می‌کند. بازیابی نسخه‌های ۱، ۲ و ۳ فهرست مفقود را خالی
می‌گیرد و رکوردهای نامعتبر و تکراری را کنار می‌گذارد. برای این فهرست
مهاجرت Dexie لازم نیست. افزودن یک برنامه از کارت هدف به تأیید شاگرد
نیاز دارد و فهرست انتخاب‌ها هدف برنامه‌ریز را تغییر نمی‌دهد.

**مقایسهٔ تاریخی.** سطح ریسک بر پایهٔ پراکندگی نمرات مرزی، ترتیب
انتخاب‌ها و تعداد قبولی‌های همان سال توضیح داده می‌شود. پیشنهادها
در صورت امکان از رشته‌های انتخاب اول و دوم، با نمرهٔ مرزی ۱۵ تا ۵۰
واحد پایین‌تر از کمترین انتخاب فعلی می‌آیند. مقایسهٔ نمرهٔ فرضی
پس از ورود مقدار توسط شاگرد آغاز می‌شود. حاشیهٔ ۱۲ نمره صرفاً برای
مقایسه است؛ یادداشت تاریخی تغییر سالانه و سهمیه‌های ولایتی را روشن
می‌کند. تخمین از روی کارنامه و تبدیل این دسته‌ها به احتمال قبولی
به دلیل نبود مدل کالیبره و دادهٔ سهمیه رد شدند.

**رادار.** هفت روز تقویمی محلی شامل امروز، بر اساس زمان پایان آزمون
بررسی می‌شوند. پاسخ‌های ثبت‌شده با جفت مضمون و `topic` گروه‌بندی
می‌شوند. دست‌کم سه پاسخ برای اولویت‌بندی لازم است و دقت ۸۵٪ به بالا
در سطح نگهداری قرار می‌گیرد. دقت ۴۰ تا ۷۵٪ و اکثریت برچسب‌های
قابل‌اصلاح سریع، به ترتیب ضریب ۱٫۲۵ و ۱٫۲۰ دارند. میانگین زمان
غلط‌های ثبت‌شده از ۹۰ ثانیه به بالا، یا اکثریت برچسب مفهوم با دقت
کمتر از ۴۰٪، مأموریت یادگیری عمیق می‌سازد. وزنِ رشتهٔ هدف از
استراتژی برنامه‌ریز می‌آید و در نبود آن وزن‌ها برابرند. جمع‌زدن
غلط‌های برچسب‌خوردهٔ تمرین بدون تمام پاسخ‌های تمرین، دقت را منحرف
می‌کند. رادار از پاسخ‌های ثبت‌شدهٔ آزمون استفاده می‌کند و سه
اولویت نخست به تمرین همان مضمون و مبحث راه می‌دهند.

## ADR-052 — نقشهٔ فتح نصاب و کتابچهٔ بقای روز آخر

**وضعیت.** فاز تثبیت حافظهٔ آفلاین پیاده شد.

**نقشهٔ نصاب.** گره‌ها از لودر نصاب و سؤال‌های تأییدشدهٔ نصب‌شده می‌آیند.
فقط شناسهٔ گرهٔ اصلی برای شمار سؤال و پیشرفت اعتبار دارد. نشان فورم واقعی
از منبع `kankor_form` گرفته می‌شود. دست‌کم دو پاسخ و دقت ۷۰٪ نشانهٔ فتح‌اند.
پس از رسیدن به این آستانه، بیش از هفت روز تأخیر یک کارت SM-2 یا بیش از
بیست‌ویک روز بی‌تمرینی، آن گره را نیازمند ترمیم می‌کند. ترتیب ترمیم از
قدیمی‌ترین کارت سررسیدشده، غلط‌های گذشته و سؤال‌های ندیده می‌گذرد. اگر همهٔ
سؤال‌های گره پیش‌تر درست پاسخ داده شده باشند، قدیمی‌ترین پاسخ‌های درست
برای مرور در دسترس‌اند. سه دقیقه یک زمان پیشنهادی برای تمرین حداکثر شش
سؤال است. پاسخ درست در ترمیم، کارت سررسیدشدهٔ همان سؤال را با کیفیت
«خوب» جلو می‌برد.

**کتابچه.** سؤال با دو غلط، یا یک غلط اخیر همراه با کارت دشوار، وارد
کتابچه می‌شود. دشواری از کیفیت ناموفق کارت موجود یا ضریب آسانی تا ۲٫۱
به دست می‌آید. دو پاسخ درست پیاپی آن را خارج می‌کند. کتابچه از همان
`topic` دسته‌بندی می‌شود، دلیل آخرین گزینهٔ نادرست و توضیح پاسخ درست را
جدا نگه می‌دارد و از DNA اشتباهات برای یادآور شخصی استفاده می‌کند.
مسیر خانه و مرور آرام روز پایانی به همین کتابچه می‌رسند. ابزارهای بومی
مرورگر چاپ و کپی محلی را انجام می‌دهند. نمای چاپ کنترل‌ها را پنهان
می‌کند و برای حفظ یک‌پارچگی کارت‌ها شکست صفحه را میان آن‌ها ترجیح می‌دهد.

**ذخیره و بدیل‌ها.** پاسخ‌های درست و غلطِ تمرین و مرور با فیلد اختیاری
`answeredAt` در همان جدول `answers` ثبت می‌شوند. پاک‌کردن برچسب، پاسخ
ثبت‌شده را پاک نمی‌کند. پاسخ‌های آزمون تاریخ پایان کارنامه را به
ارث می‌برند. پاسخ قدیمیِ فاقد زمان در شمار پاسخ‌ها می‌آید، ولی
برای آن تاریخ تمرین ساخته نمی‌شود. Dexie نسخهٔ ۸ و پشتیبان نسخهٔ ۳
می‌مانند و فایل‌های پشتیبان قدیمی همچنان خوانده می‌شوند.
جدول جدا برای نقشه و کتابچه به دلیل تکرار داده و نیاز به همگام‌سازی،
اعتباردادن هم‌زمان به گره‌های فرعی به دلیل شمارش دوباره، و PDFساز خارجی
به دلیل حجم اضافه و نیاز به نگهداری رد شدند.

## ADR-053 — باشگاه محاسبهٔ بدون ماشین‌حساب

**وضعیت.** باشگاه آفلاین دری و پشتو پیاده شد.

**تولید سؤال.** هر دور ده سؤال از یکی از شش دسته دارد. موتور خالص از
بذر Mulberry32 برای انتخاب اعداد، الگوها و ترتیب گزینه‌ها استفاده می‌کند.
کسرهای ساده‌شده با `BigInt` و اعشار پایان‌پذیر با تقسیم صحیح ساخته
می‌شوند. مقدارهای مثلثاتی به شکل دقیق می‌آیند. هر سؤال چهار مقدار متمایز،
یک راه کوتاه حل و سه توضیح متناسب با تلهٔ هر گزینهٔ غلط دارد. برای مثال،
در تبدیل دما فرض گردکردن اختلاف دو مقیاس به ۲۷۳ در صورت سؤال توضیح داده
می‌شود. عبارات، گزینه‌ها و گام حل از `MathText` و قرارداد BiDi در ADR-026
استفاده می‌کنند.

**تمرین و رکورد.** مسیر `#/calc-club` جداگانه بارگذاری می‌شود و در
پیش‌کش PWA قرار می‌گیرد. خانه و بانک به آن راه دارند و نوار پایین
چهار مقصد دارد. زمان‌شمار فقط زمان پاسخ‌دهی در صفحهٔ قابل‌دید را جمع
می‌کند و هنگام خواندن توضیح متوقف است. برای هر دسته، ابتدا تعداد پاسخ‌های
درست و سپس زمان معیار انتخاب بهترین دور است. بهترین دورها در `meta`
نگه‌داری می‌شوند و `calcClubRecords` به‌صورت اختیاری در پشتیبان JSON v3
می‌آید. Dexie همچنان نسخهٔ ۸ است و بازیابی فایل‌های v1 و v2 نیز پشتیبانی
می‌شود. نتیجه فقط کارکرد همان تمرین را گزارش می‌کند.

**بدیل‌ها.** محاسبهٔ جواب با ممیز شناور به‌دلیل خطای نمایش و خطر گزینه‌های
هم‌ارزش رد شد. قراردادن سؤال‌های تولیدی در بانک یا آمار آزمون، دادهٔ مطالعه
و کارنامه را تغییر می‌داد. استفاده از جدول تازه و موتور بیرونیِ نمایش
فرمول هم به مهاجرت یا وابستگی اضافه نیاز داشت. تولید در حافظه و ذخیرهٔ
بهترین دور در ساختار موجود نیاز آفلاین را پوشش می‌دهند.

## ADR-054 — حالت بی‌برقی، گزارش خانواده و تمرین آرام

**وضعیت.** سه قابلیت آفلاین دری و پشتو پیاده شدند.

**بی‌برقی.** مقدار `blackout` از همان ترجیح تم و اعتبارسنجی پشتیبان
استفاده می‌کند. پس‌زمینه پیش از نخستین نمایش سیاه است و با روشن شدن
تم، افکت شیشه، سایه و حرکت CSS متوقف می‌شوند. رنگ متن و مرز کنترل‌ها
برای سطح تیره سنجیده می‌شوند. روشن، تاریک و کاغذ گرم برای استفاده و
بازیابی پیشین در دسترس‌اند. نمایش یک تخمین صرفه‌جویی رد شد، چون مصرف
به نوع صفحه و روشنایی دستگاه وابسته است.

**گزارش خانواده.** گزارش از پاسخ‌های ثبت‌شده در دو بازهٔ بدون هم‌پوشانی
هفت‌روزه استفاده می‌کند. پاسخ‌ آزمون که زمان مستقل ندارد به تاریخ پایان
آزمون نسبت داده می‌شود. برای شمار روزهای فعال، تاریخ محلی پاسخ‌ها جدا می‌شود
و سقف بازه هفت روز است. زمان دقیق از میلی‌ثانیهٔ ثبت‌شده می‌آید. اگر زمان
دقیق یک آزمون تکمیل‌شده ناقص باشد، فقط بخش پوشش‌داده‌نشده از مدت ثبت‌شدهٔ
همان آزمون افزوده می‌شود. زمان ناموجود در تمرین به‌عنوان دادهٔ ناموجود اعلام
می‌شود. مقایسهٔ دقت کل به پنج پاسخ در هر بازه و بهترین بهبودِ مضمون به
سه پاسخ در هر بازه و تغییر مثبت نیاز دارد. رکورد باشگاه تاریخ ندارد و فقط
به‌عنوان بهترین رکورد تا امروز نمایش داده می‌شود. کاپی، انتخاب دستی متن
و چاپ روی دستگاه انجام می‌شوند.

**تمرین آرام.** تنفس اختیاری شامل دو چرخهٔ دم، مکث و بازدم و یک پایان کوتاه
است. مدرک‌ها از سابقهٔ واقعی و نقشهٔ فتح گرفته می‌شوند. مقایسهٔ ابتدا و انتها
نیازمند بیست پاسخ دارای تاریخ است. تمرین بدون زمان‌سنج، حداکثر پنج سؤال
نصب‌شده و تأییدشده را با اولویت پاسخ درست قبلی در سختی آسان یا متوسط باز
می‌کند. جلسه از مسیر ثبت موجود تمرین استفاده می‌کند و بازخورد صوتی و لرزشی
در این جلسه غیرفعال است.

**سازگاری و بدیل‌ها.** مسیرهای جدید تنبل‌بارگذاری و در پیش‌کش PWA نصب
می‌شوند. دسترسی در خانه و تنظیمات است و نوار موبایل چهار مقصد دارد.
ذخیرهٔ گزارش جدید در دیتابیس به دلیل تکرار داده رد شد. Dexie نسخهٔ ۸ و
پشتیبان نسخهٔ ۳ حفظ شدند و نسخه‌های پیشین بازیابی می‌شوند. گزارش و تمرین
آرام هیچ امتیاز پیش‌بینی‌شده‌ای تولید نمی‌کنند.

## ADR-055 — دوئل آفلاین و بستهٔ آزمون استاد

**تصمیم.** مسیر تنبل‌بار `#/duel` از خانه و تنظیم آزمون باز می‌شود. حالت‌های
`duel` و `teacher` همان موتور، وضعیت نیمه‌کاره، کارنامه و مرور پاسخ را استفاده
می‌کنند. آزمون بدون زمان‌سنج نیز زمان سپری‌شده از آغاز تا ثبت و زمان فعال هر
سؤال را نگه می‌دارد. کارنامه هر دو توضیح و برچسب DNA را در نمای مشترک سؤال حفظ
می‌کند. در نسخه‌ای که این تصمیم روی آن آغاز شد، آخرین تصمیم ADR-054 بود و
یادداشت صوتی در مخزن موجود نبود.

**کدها.** `K5` شامل نسخه، هش مضمون، گزینه‌های تعداد و وقت، بذر و اثر انگشت
فهرست شناسه‌های تأییدشدهٔ مرتب‌شده است. کد `R5` شامل بذر، تعداد درست، کل و
زمان سپری‌شده به ثانیه است. هر دو از Crockford Base32 با CRC-5 (چندجمله‌ای
`x⁵ + x² + 1`، مقدار آغازین صفر، بیت پرارزش نخست) استفاده می‌کنند. انتخاب با
مرتب‌سازی شناسه، Mulberry32 و درهم‌آمیزی فیشر–یتس قطعی است. اثر انگشت ده‌بیتی
برای تشخیص اختلاف‌های معمول نصب است و می‌تواند برخورد داشته باشد. هش مبهم
مضمون، اختلاف اثر انگشت یا کمبود سؤال مانع شروع است. کد نتیجه از سوی هم‌صنفی
ارائه می‌شود. بذر و تعداد سازگار شرط مقایسه‌اند. تعداد درست معیار نخست و زمان
معیار رفع تساوی است. زمان خارج از ظرفیت کد کوتاه به همان مقدار ثبت‌شده در
کارنامه باقی می‌ماند.

**بستهٔ استاد.** `kankor-exam-pack-v1` عنوان، وقت، تاریخ ساخت و فهرست مرتب
شناسه‌ها را در JSON نگه می‌دارد. `T5-` و UTF-8 Base64URL همان داده را به متن
قابل انتقال تبدیل می‌کنند. مدرس می‌تواند JSON را نیز ذخیره یا با API بومی
اشتراک‌گذاری ارسال کند. تطابق شناسه، تأیید سؤال و ترتیب پیش از آغاز بررسی و در
تراکنش آغاز آزمون دوباره اعتبارسنجی می‌شوند. سؤال جایگزین نمی‌شود.

**ذخیره و بدیل‌ها.** نسخهٔ موجود Dexie ۸ است. طرح جدید در همان رکوردهای آزمون
ذخیره می‌شود و پشتیبان JSON ۳ و بازیابی ۱ تا ۳ ادامه دارد. ایجاد جدول تازه،
ارسال متن سؤال در بسته، حساب کاربری یا جدول رتبه‌بندی آنلاین کنار گذاشته شدند.
بسته‌ها فقط دادهٔ لازم برای اجرای آزمون از محتوای از پیش نصب‌شده را حمل می‌کنند.

## ADR-056 — نردبان سرنخ و چرک‌نویس انگشتی

**نردبان.** تمرین تعاملی بانک و مرور SM-2 با درخواست شاگرد، نخست مبحث و
ارجاع درس را نشان می‌دهند. جملهٔ نخست تنها از توضیح چندجمله‌ای گرفته می‌شود
و اگر عبارت پاسخ درست یا نشانهٔ مستقیم جواب را داشته باشد، کنار می‌رود.
پلهٔ دوم دو گزینهٔ غلط را با انتخاب قطعی از شناسهٔ سؤال غیرفعال می‌کند و
دلیل ثبت‌شدهٔ همان گزینه‌ها را می‌آورد. حل کامل از همان نمای توضیح‌های سؤال
پخش می‌شود. در حلِ بدون پاسخ، هیچ گزینه‌ای به نام شاگرد ثبت نمی‌شود. آزمون‌ها،
فورم‌های واقعی، دوئل، آزمون استاد و یادآوری مستقلِ زمان‌بندی‌شده سرنخ ندارند.
پس از پاسخ غلط، توضیح پاسخ درست، کادر گزینهٔ انتخاب‌شده و DNA حفظ می‌شوند.

**مرور.** سقف کیفیت پاسخ درست با راهنمای مبحث ۳ و با حذف دو گزینه ۲ است.
پاسخ مستقل و پاسخ غلط قاعدهٔ قبلی را دارند. دیدن حل کامل بدون پاسخ، کارت را
برای مرور دوباره زمان‌بندی می‌کند و به شمار جواب‌های روزانه اضافه نمی‌شود.
استفاده از سرنخ یا دیدن حل به‌خودی‌خود زمان آخرین اشتباه را تغییر نمی‌دهد.

**چرک‌نویس.** همان ورق و Canvas موجود در آزمون برای تمرین، مرور و باشگاه
محاسبه بازاستفاده می‌شود. نقطه‌ها نرمال‌شده و عرض خط و نسبت تصویر صفحه اولیه
حفظ می‌شوند. هنگام تغییر اندازه، ناحیهٔ رسم متناسب در بوم جا می‌گیرد و خط‌ها
از دادهٔ برداری دوباره رسم می‌شوند. ابزارها شامل قلم، رنگ سبز، پاک‌کن، واگرد
و پاک‌کردن صفحه‌اند. نیمه‌شفاف اختیاری و با ترجیح کاهش شفافیت سازگار است.
صفحه‌ها در حافظهٔ همان جلسه سقف دارند. ذخیرهٔ تصویر یا دادهٔ رسم در Dexie و
پشتیبان برای سبک‌ماندن فایل‌ها کنار گذاشته شد. هیچ فیلد تازه‌ای در بانک سؤال،
Dexie یا پشتیبان JSON اضافه نشد.

## ADR-057 — قدم هوشمند امروز، اشتراک آفلاین و فیلترهای مشترک

**خانه.** یک اقدام از دادهٔ محلی انتخاب می‌شود. ترتیب آن ادامهٔ آزمون،
مرور سررسید، ترمیم گره، تمرین مبحث پربازده، وظیفهٔ برنامه و تمرین آغازین
است. ترمیم مستقیم از خانه در همان جلسهٔ نقشه باز می‌شود. پیشنهاد رادار به
مباحث دارای سؤال نصب‌شده محدود است. مرور و تمرین ثبت‌شده و پاسخ‌های آزمون،
شمار این هفتهٔ محلی را از شنبه می‌سازند. سه گروه ابزار و بخش بازشدنی آزمون‌ها
و پیشرفت، دسترسی‌های قبلی را حفظ می‌کنند. تعیین سطح در راهنمای نخستین ورود
و تنظیم آزمون در دسترس است. نوار پایین چهار مقصد دارد.

**اشتراک.** دعوت و نتیجهٔ دوئل، فایل استاد، گزارش خانواده و متن کتابچه از
یک سرویس استفاده می‌کنند. Android بستهٔ JSON را موقتاً در کش اپ می‌نویسد و
با مجوز خواندن همان فایل در برگهٔ اشتراک سیستم می‌فرستد. وب از Web Share
استفاده می‌کند. بستن برگه در وب موجب کپی نمی‌شود. در صورت نبود اشتراک،
متن کپی می‌شود و فایل می‌تواند دانلود شود. اگر کپی هم ممکن نباشد متن
قابل‌انتخاب می‌ماند. هیچ مقصد شبکه‌ای در اپ تنظیم نمی‌شود.

**فیلتر و سازگاری.** شمار مضمون، مبحث، سختی و منبع در یک پیمایش مشترک از
سؤال‌های نصب‌شده به‌دست می‌آید. بانک هنگام تغییر مضمون، گزینه‌ها را از همان
نتیجه برمی‌دارد. ترتیب آموزشی برای مضمون مشخص، ترتیب الفبایی برای کل بانک،
و مسیر سریع کلیدهای نمایه برای خواندن صرفاً نام مباحث حفظ می‌شود. گروه‌بندی
فقط با `topic` انجام می‌شود. از شمارش جداگانه سایر نماها صرف‌نظر شد.
توضیح پاسخ درست و دلیل گزینهٔ غلط، DNA، سرنخ و چرک‌نویس از مسیرهای موجود
استفاده می‌کنند. شاخه Dexie نسخهٔ ۸ و پشتیبان JSON نسخهٔ ۳ دارد و نسخه‌های
۱ تا ۳ بازیابی می‌شوند. جدول صوتی در مرحلهٔ بعد با ADR-058 اضافه شد.

## ADR-058 — یادداشت صوتی شخصی و پخش پی‌درپی

**وضعیت.** ضبط و پخش یادداشت صوتی در دری و پشتو پیاده شدند.

**ذخیره.** Dexie v9 جدول `voiceNotes` را با کلید یکتای سؤال و شاخص
`updatedAt` اضافه می‌کند. یادداشت تازه پس از ثبت موفق جای نسخهٔ قبلی
را می‌گیرد. سقف هر یادداشت ۱۵ ثانیه و ۳۰۰ کیلوبایت است. ضبط کوتاه‌تر
از نیم ثانیه پذیرفته نمی‌شود. سقف دستگاه ۱۵۰ یادداشت یا ۲۰ مگابایت است.
کنترل سقف و ثبت در یک تراکنش انجام می‌شود تا دو ثبت هم‌زمان نتوانند
از حد بگذرند. حذف بستهٔ سؤال یا بازیابی و پاک‌کردن پیشرفت متنی، فایل‌های
صوتی را حذف نمی‌کند. حذف صوتی از کنترل خود یادداشت یا بخش حافظهٔ صوتی
انجام می‌شود. JSON همچنان نسخهٔ ۳ است و بازیابی نسخه‌های ۱، ۲ و ۳
جدول صوتی را دست‌نخورده می‌گذارد.

**ضبط و پخش.** مرورگر فقط پس از لمس دکمهٔ ضبط، درخواست میکروفون می‌دهد.
MediaRecorder ابتدا با نرخ کم تلاش می‌کند و فرمت را بر اساس پشتیبانی
مرورگر می‌گیرد. توقف، لغو، خروج از صفحه و رفتن به پس‌زمینه مسیرهای
میکروفون را می‌بندند. ضبط ناتمام هنگام رفتن به پس‌زمینه کنار گذاشته
می‌شود. پخش از یک عنصر صوتی مشترک استفاده می‌کند و با تغییر یا حذف
یادداشت، نشانی فایل محلی آزاد می‌شود. ترتیب فهرست پخش همان ترتیب
نمایش سؤال‌ها در کتابچهٔ بقاست. نوار پخش و کنترل‌های صوتی هنگام چاپ
پنهان می‌شوند. مجوزهای Android با درخواست ضبط پل Capacitor سازگارند.

**بدیل‌ها.** افزودن صوت به پشتیبان JSON حجم آن را زیاد می‌کرد. ذخیرهٔ
چند ضبط برای یک سؤال، مدیریت حافظه و انتخاب نسخهٔ شنیدنی را دشوار
می‌کرد. پخش مستقل به ازای هر کارت نیز اجازه می‌داد دو یادداشت هم‌زمان
شنیده شوند. کنترل صوتی پس از توضیح درست، دلیل گزینهٔ غلط و بازخورد
DNA می‌آید تا توضیح‌های درسی در جای خود خوانده شوند.

## ADR-059 — خانهٔ سه‌بخشی و دسترسی ابزارها از جای مرتبط

**تصمیم.** خانه فقط «قدم امروز»، «هدف و مسیر من» و دو پیوند سبک برای آزمون
سریع و تمرین آرام را نشان می‌دهد. شاگردی که هیچ پاسخی ثبت نکرده و آزمون فعال
ندارد، از تمرین کوتاه شروع می‌کند. شمار فعالیت هفته فقط وقتی مثبت است دیده
می‌شود. کتابچه تنها با وجود سؤال سرسخت و در بازهٔ چهارده روز پایانی یا
دورهٔ نهایی فعال ظاهر می‌شود. عدد کنار هدف، حد قبولی تاریخی از جدول رسمی
عمومی است و سهمیهٔ ولایتی را شامل نمی‌شود.

**جای ابزارها.** بانک میان فهرست، نقشه و سرسخت‌ها پیوند دارد و تعداد
سرسخت‌ها از همان قواعد کتابچه خوانده می‌شود. باشگاه محاسبه و یادآوری
فاصله‌دار از بانک باز می‌شوند. فورم‌ها با دوئل و آزمون صنف، و برنامه‌ریز با
شبیه‌ساز پنج انتخاب، نوار پیوند مشترک دارند. آزمون هفتگی در تنظیم آزمون و
حلقهٔ روزانه و آمادگی در آمار قرار دارند. تنظیمات و کارنامه به گزارش
هفتگی خانواده پیوند دارند. صفحات فرعی پیوند بازگشت روشن دارند.

**دلیل و بدیل.** گروه‌بندی هشت ابزار یا پنهان‌کردن همان فهرست زیر یک
دکمهٔ «بیشتر» همچنان شاگرد را وادار به جست‌وجو در خانه می‌کرد. انتقال
پیوندها به صفحهٔ مربوط، تصمیم شروع مطالعه را در صفحهٔ نخست ساده کرد.
مسیرها، بارگذاری تنبل، چهار مقصد نوار موبایل، توضیح‌های پاسخ، یادداشت
صوتی، Dexie نسخهٔ ۹ و پشتیبان JSON نسخهٔ ۳ حفظ شدند.

## ADR-060 — زبان ساده و قدم‌های روشن

**تصمیم.** عنوان‌ها و پیام‌های دری و پشتو با واژه‌هایی بازنویسی شدند که
شاگرد در صنف به‌کار می‌برد. اصطلاح‌های فنی در شناسه‌های داخلی می‌مانند.
عنوان‌ها، برچسب‌های دکمه، اعلان‌ها و متن‌های قابل‌فرستادن از همان واژه‌نامه
خوانده می‌شوند تا هر ابزار در جاهای مختلف نام آشنا داشته باشد.

**راهنما.** آغاز آرام، راهنمایی سؤال، انتخاب رشته، مسابقه با رفیق و
امتحان صنفی یک توضیح کوتاه و قدم‌های شماره‌دار دارند. دفترچهٔ اشتباهات،
مرور کوتاه و ورقهٔ حلقه‌زنی هدف خود را در یک جمله روشن می‌کنند. در
مسابقه و امتحان صنفی، فهرست راهنما ترتیب کار را نشان می‌دهد. در راهنمایی
سؤال، شماره از همان حالت فعلی سؤال می‌آید. شماره‌ها با `faNum` نمایش
داده می‌شوند و متن در عرض ۳۲۰ پیکسل جا می‌گیرد.

**بدیل و مرز کار.** افزودن صفحهٔ آموزشی جداگانه یا الزام به گذر از هر
قدم کنار گذاشته شد، زیرا شاگرد می‌تواند همان کار را در صفحهٔ فعلی
انجام دهد. یادداشت نتایج عمومی ۱۴۰۵ و سهمیه‌های ولایتی و هر دو توضیح
پاسخ غلط حفظ شدند. مسیرها، داده‌ها، قواعد تمرین، ذخیرهٔ پیشرفت، Dexie
نسخهٔ ۹ و پشتیبان JSON نسخهٔ ۳ تغییر نکردند.

## ADR-061 — خلاصهٔ درس و فورمول‌های ستاره‌دار آفلاین

**داده و نمایش.** خلاصه‌ها، فورمول‌ها، دلیل هر گزینهٔ غلط و مقایسه‌ها در
`lessonBriefs.json` هستند. شناسه و عنوان اصلی هر درس از نصاب می‌آید و عنوان
پشتو برای بستهٔ نخست در دادهٔ خلاصه آمده است. دروازهٔ نمایش فقط
`verified: true`، شناسهٔ یکتای موجود در نصاب، متن کامل هر دو زبان، کارت‌های
یکتا، یک جای خالی سازگار با جواب، سه گزینهٔ غلط متمایز با دلیل‌های جدا و
مقایسه‌های معتبر را می‌پذیرد. درس ناقص یا تکراری در فهرست و نشان‌ها نمی‌آید.
بستهٔ نخست شش گره دارد. تمرین‌ها توضیح آموزشی‌اند و ادعای نقل عین کتاب یا
پوشش کامل نصاب ندارند.

**جریان خواندن و تمرین.** دو مسیر تنبل‌بار `#/lesson/:nodeId` و
`#/cheat-sheets` پیش از آفلاین شدن در بستهٔ وب ذخیره می‌شوند. بانک، پیشرفت
درس‌ها و وظیفهٔ برنامه‌ریز هنگام وجود خلاصه راه مستقیم می‌دهند. پیوند
نامعتبر به فهرست خلاصه‌ها برمی‌گردد. تمرین جای خالی پس از پاسخ، فورمول کامل
و هر سه دلیل را جدا نشان می‌دهد. بازی «اولی یا دومی؟» ویژگی را یکی‌یکی
می‌آورد و دلیل همان مورد را نشان می‌دهد. نمایش علمی از `MathText` و
جداسازی جهت ADR-026 استفاده می‌کند. پاسخ‌های این تمرین در آمار سؤال‌های
بانک ثبت نمی‌شوند. خانه و چهار مقصد نوار پایین حفظ شدند.

**ستاره و سازگاری.** کلید پایدار ستاره از شناسهٔ گره و شناسهٔ فورمول ساخته
می‌شود. نوشتن در جدول `meta` با تراکنش انجام می‌شود و نسخهٔ Dexie همچنان
۹ است. ستاره‌های پذیرفته‌شده در بخش مستقل دفترچهٔ اشتباهات، چاپ و متن
اشتراک دیده می‌شوند و با پیوند مستقیم به همان کارت باز می‌شوند. ستاره‌ها
فیلد اختیاری `lessonStars` در پشتیبان JSON نسخهٔ ۳ هستند. ورود پشتیبان،
رکورد نامعتبر یا تکراری را کنار می‌گذارد و نسخه‌های پیشین بدون این فیلد
بازیابی می‌شوند. پاک‌کردن پیشرفت، ستاره‌ها را نیز پاک می‌کند.

**بدیل‌ها.** افزودن خلاصه‌ها به بانک سؤال، فصل آموزشی را با منبع آزمون و
کارنامه مخلوط می‌کرد. افزودن مقصد تازه به نوار پایین یا پیوندی در خانه
کنار گذاشته شد. جدول یا نسخهٔ جداگانهٔ دیتابیس برای چند شناسهٔ ساده لازم نبود.

## ADR-062 — سرمه‌ای نیمه‌شب و سطوح تمیز

**تصمیم.** در تم روشن، زمینهٔ سفیدِ خنک و کارت‌های سفید، کارت «کار امروز»،
سربرگ بانک و فورم‌ها و تب فعال نوار پایین را از هم متمایز می‌کنند. این
سه سطح برجسته از سرمه‌ای نیمه‌شب استفاده می‌کنند. تم تاریک همین ترتیب
بصری را با سطح سرمه‌ای خوانا نگه می‌دارد. کاغذ گرم رنگ‌های خودش را دارد
و بی‌برقی از زمینه و کارت سیاه مطلق، مرز ساده و هیچ سایه، محوشدگی یا
حرکت استفاده می‌کند. رنگ، شعاع و سایه از توکن‌های مشترک می‌آیند؛ رنگ
آغاز تم روشن در وب و اندروید با زمینهٔ صفحه هماهنگ شده است.

**چیدمان.** خانه سه بخش دارد. شمار پاسخ‌های هفته، روزهای فعال هفته و
پیشرفت هدف امروز فقط پس از ثبت پاسخ در یک نوار می‌آیند. جست‌وجوی بانک
با همان رفتار در سربرگ قرار می‌گیرد. هر چهار مقصد نوار پایین نام
دسترس‌پذیر و ناحیهٔ لمس دست‌کم ۴۴ پیکسلی دارند. در عرض‌های باریک فقط
نام تب فعال دیده می‌شود. رنگ و مرز کادر توضیح پاسخ
و کادر دلیل گزینهٔ غلط همچنان آن‌ها را از یکدیگر جدا می‌کنند. مسیرها،
منطق تمرین، داده‌های محتوا، Dexie نسخهٔ ۹ و پشتیبان JSON نسخهٔ ۳ حفظ
شده‌اند.

**پرداخت تکمیلی.** نقش خطی کم‌رنگ کارت «کار امروز» در بی‌برقی پنهان
است. خلاصهٔ سه‌ستونهٔ خانه آمار همان هفتهٔ شنبه تا جمعه را نشان
می‌دهد و تا ثبت پاسخ پنهان است. دو اقدام سریع در یک کارت با نشان‌های
دایره‌ای قرار دارند. سربرگ خمیدهٔ بانک دکمهٔ باز و بسته کردن همان
فیلترهای پیشرفته را کنار جست‌وجو می‌آورد. خلاصهٔ درس، انتخاب‌ها،
دفترچه و کارنامه از برگهٔ هم‌پوشان استفاده می‌کنند. حلقهٔ کارنامه
درصد پاسخ‌های درست آزمون و حلقهٔ نصاب سهم درس‌های خوب یادگرفته‌شده
از کل نصاب را نشان می‌دهد. آیکون‌های خطی به SVG داخلی و جهت نمایش
متن متکی‌اند. کنترل‌های اشتراک موجود در سربرگ کارنامه و دفترچه قرار
گرفته‌اند.

**بدیل ردشده.** نئومورفیسم سنگین با چند سایهٔ پررنگ روی کارت و ورودی،
مرز کنترل‌ها را کم‌خوانا و تشخیص عمل اصلی را دشوار می‌کرد. مرز باریک،
سایهٔ سبک و فاصلهٔ روشن میان بخش‌ها سلسله‌مراتب را مشخص می‌کنند.

## ADR-063 — ادامه تمرین و زمان مرور

**تصمیم.** شاگرد می‌تواند یک تمرین عادی بانک را روی همان دستگاه ادامه دهد.
«کار امروز» نخست امتحان فعال، سپس تمرین نیمه‌کاره و پس از آن مرورهای
رسیده را نشان می‌دهد. وقت خروج، ترتیب سؤال‌ها، جای فعلی، گزینه‌های انتخابی
و خط‌خورده، نشانی‌ها، حدس‌ها و راهنمایی‌ها در دستگاه می‌مانند. آغاز تمرین
تازه پس از ثبت پاسخ به تأیید شاگرد نیاز دارد. پاسخ‌های قبلی در آمار می‌مانند.

**ثبت پاسخ.** برنامه پاسخ تمرین عادی یا مرور سه‌سؤالی، پیشرفت، شمار روزانه
و تغییرات صف مرور را در یک تراکنش Dexie ثبت می‌کند. بررسی نسخهٔ تمرین
جلوی بازنویسی از صفحهٔ قدیمی را می‌گیرد. پشتیبان نسخهٔ ۳ نشان حدس را با
پاسخ ثبت‌شده نگه می‌دارد. پاک‌کردن پیشرفت یا بازیابی پشتیبان، تمرین
نیمه‌کارهٔ دستگاه را کنار می‌گذارد.

**زمان مرور.** حدس درست نمرهٔ کامل می‌گیرد و برای مرور تا یک روز دیگر
ثبت می‌شود. موعد زودتر حفظ می‌شود. برای مرور جداگانهٔ سه سؤال تازه، اگر
از یک مبحث دست‌کم دو پاسخ داریم و حداقل نصف پاسخ‌ها غلط یا حدسی باشند،
فاصله ۲۴ ساعت است. اگر همهٔ پاسخ‌ها درست و بدون حدس باشند، فاصله
۷۲ ساعت است. در حالت‌های دیگر، از جمله داشتن یک پاسخ، فاصله ۴۸ ساعت است.
موعد مروری که پیش‌تر ثبت شده تغییر نمی‌کند.

**دلیل و بدیل.** ذخیرهٔ همهٔ پاسخ‌ها هنگام خروج با بسته‌شدن ناگهانی برنامه
قابل اعتماد نبود. ذخیره با هر اقدام این خطر را کم می‌کند. انتخاب تصادفی از
کل بانک هم به مضمون پُرسؤال سهم بیشتری می‌داد. در تمرین مختلط، گروه‌های
درسی موجود به نوبت سهم می‌گیرند و مضمون‌های هر گروه نیز نوبتی انتخاب
می‌شوند. در امتحان و تمرین هدفمند، قاعدهٔ انتخاب قبلی حفظ می‌شود.

## ADR-064 — پروفایل شاگردان در گوشی مشترک

**تصمیم.** شاگرد اول همان پایگاه دادهٔ `kankor` و تنظیمات پیشین را نگه
می‌دارد. نام هر شاگرد قابل تغییر است. برای شاگرد تازه یک شناسهٔ تصادفی،
یک پایگاه دادهٔ جدا و کلیدهای جدا برای تنظیمات می‌سازیم. هنگام افزودن
شاگرد، تنها بانک نصب‌شده و تنظیمات زبان، رنگ و خواندن کاپی می‌شود.
پس از تکمیل کاپی، نام در فهرست ثبت می‌شود. در صورت کمبود جای ذخیره،
برنامه کاپی ناکام را پاک می‌کند و شاگرد فعلی تغییر نمی‌کند.

**دلیل.** اگر همهٔ شاگردان در یک جدول باشند، از قلم افتادن شرط شناسه در
یک گزارش یا هنگام پاک‌کردن پیشرفت می‌تواند اطلاعات دو شاگرد را درهم کند.
با تغییر شاگرد، برنامه دوباره از خانه باز می‌شود تا تمرین، امتحان و
یادداشت‌های بازِ شاگرد پیشین در صفحه نماند. هر پنجره تا زمان بارگذاری
دوباره با همان شناسه کار می‌کند.

**پیامد.** پروفایل‌ها رمز ندارند و هر کسی که به گوشی دسترسی دارد می‌تواند
شاگرد را تغییر دهد. هر کاپی بانک جای جدا می‌گیرد. بسته‌های بعدی را باید
برای هر شاگرد جدا به‌روز کرد. پشتیبان‌گیری و بازیابی به شاگرد فعلی محدود
است. فایل پشتیبان فهرست شاگردان، تمرین نیمه‌کاره و یادداشت صوتی را در بر
نمی‌گیرد.
