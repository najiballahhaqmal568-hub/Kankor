# تصدیق خودکار سؤال‌های کانکور با دو گفت‌وگوی مستقل

هر بچ فقط یک مضمون دارد. قالب زیر برای Gemini در وب، دسکتاپ یا موبایل است.
برای پاس اول یکی از الگوهای ۱A و ۱B را انتخاب کنید. نتیجه را با شناسه‌های
یکتا در `content/factory/inbox/` ذخیره کنید. خودتان لازم نیست درستی علمی
گزینه را داوری کنید. اگر پاس‌ها هم‌رأی نباشند یا شاهد کافی نداشته باشند، سؤال
خودکار به قرنطین می‌رود.

**پاس دوم را همیشه در یک گفت‌وگوی کاملاً تازه آغاز کنید.** در آن گفت‌وگو فقط
همان PDF کتاب درسیِ وزارت معارف و متن تولیدشده با `factory:blind` را بفرستید.
فورم اصلی، کلید چاپی، نتیجهٔ پاس اول، متن شاهد پاس اول و فایل نصاب را به ممیز
ندهید. اگر Gemini امکان استفاده از حافظه یا شخصی‌سازی گفت‌وگوی قبلی را دارد،
برای این کار از گفت‌وگوی موقت یا بدون آن زمینه استفاده کنید.

## شناسه‌های معیار مضامین

`ریاضیات`، `فزیک`، `کیمیا`، `بیولوژی`، `دری`، `پشتو`، `انگلیسی`،
`علوم دینی`، `تاریخ` و `جغرافیه`. مقدار `curriculum_node_id` باید از
`src/data/curriculum.json` و مربوط به همان مضمون باشد. در پاس اول برای نگاشت
گره، فایل نصاب را همراه PDF پیوست کنید. مرجع علمی فقط PDF کتاب است.

## پاس ۱A — عکس فورم + PDF کتاب درسی

عکس‌های فورم، PDF کتاب درسی مربوط و فایل نصاب را در گفت‌وگوی اول پیوست کنید،
سپس متن زیر را بفرستید.

```text
شما ویراستار سؤال کانکور افغانستان هستید. فقط یک مضمون از فورم‌های پیوست را
استخراج کنید. سؤال و چهار گزینه را به ترتیب چاپی بخوانید. شماره، ارقام، نشانه‌ها،
نفی‌ها و فورمول‌ها را دقیق نگه دارید. متن ناخوانا را حدس نزنید. اگر خواندن کامل
یک ردیف ممکن نیست آن را نسازید.

اگر خود فورم کلید چاپی دارد، اندیس آن را در form_key_index مستقل از حل خود ثبت
کنید: گزینهٔ اول 0، دوم 1، سوم 2 و چهارم 3. اگر کلید چاپی وجود ندارد، null
بنویسید. کلید را با نتیجهٔ حل هماهنگ یا اصلاح نکنید.

هر سؤال را فقط با PDF کتاب درسی وزارت معارف حل کنید. برای هر گزینهٔ غلط، دلیل
مشخص و اصیل دری بنویسید. برای گزینهٔ درست جداگانه توضیح دهید چرا درست است. نشانهٔ پاسخ را در متن سؤال یا گزینه‌ها نگذارید.
explanation دلیل جمع‌بندی پاسخ درست است. textbook_quote را عیناً و پیوسته
از کتاب کپی کنید، دست‌کم ۲۰ نویسه. textbook_page شمارهٔ چاپی همان صفحه به‌شکل
رشته است. اگر شاهد کافی نیافتید، نقل یا صفحه را نسازید و اعتماد را low بگذارید.
برای ابهام در متن، جواب، یا تطبیق شاهد، high ندهید. برای مسئلهٔ محاسباتی در
صورت نیاز math_check_steps را جداگانه بنویسید.

id باید یکتا، پایدار و بدون فاصله باشد (مانند کد فورم و شمارهٔ سؤال). subject
شناسهٔ معیار مضمون و curriculum_node_id شناسهٔ واقعی گرهٔ اصلی همان مضمون از
فایل نصاب است. topic عنوان آن گره است. difficulty یکی از آسان، متوسط، دشوار،
language مطابق زبان متن سؤال و source مرجع فورم است.

برای سؤال از کتاب یا بانک سؤالات، source_type را "bank" بگذارید. برای سؤال
فورم واقعی کانکور گذشته، source_type را "kankor_form" بگذارید و برای همهٔ
سؤال‌های همان دفترچه یک form_id ثابت مانند "kankor-1403-kabul-r1" و exam_year
به‌شکل عدد صحیح هجری خورشیدی (۱۳۸۰ تا ۱۴۵۰) ثبت کنید. form_title، exam_province
و exam_round را در صورت معلوم بودن بنویسید. form_question_number شمارهٔ چاپی
سؤال در دفترچه است (عدد ۱ تا ۱۶۰). مشخصات فورم را حدس نزنید.

فقط یک آرایهٔ JSON معتبر بدهید. خروجی باید فقط JSON باشد. هر شیء این
فیلدها را دارد: id، subject، curriculum_node_id، topic، difficulty، question،
options (دقیقاً چهار شیء با text و correct بولی. why_correct فقط برای گزینهٔ
درست و why_wrong فقط برای هر گزینهٔ غلط)، explanation، chapter_ref (در صورت
نامشخص بودن رشتهٔ خالی)، language، source، source_type، مشخصات فورم طبق بالا،
form_key_index، pass1_confidence
(high/medium/low)، textbook_quote، textbook_page و در صورت معلوم بودن
textbook_grade (عدد 10/11/12) و math_check_steps. تنها یک گزینه correct:true
باشد. در صورت عدم اطمینان confidence را پایین بگذارید. verified اضافه نکنید.
```

## پاس ۱B — ساخت سؤال از فصل کتاب، بدون فورم

PDF کتاب درسی و فایل نصاب را در گفت‌وگوی اول پیوست کنید. در خط اول، مضمون،
فصل و تعداد مدنظر را مشخص کنید.

```text
مضمون، فصل و شمار سؤال درخواستی: [اینجا بنویسید]

فقط از فصل تعیین‌شده در PDF پیوست وزارت معارف افغانستان سؤال چهارگزینه‌ای
در سطح کانکور بسازید. سؤال باید بدون ارجاع بیرونی، دقیق و دارای یک جواب درست
باشد. برای گزینه‌های غلط خطای جدا و مشخص را به دری توضیح دهید. فورمول‌ها،
قیود و استثناهای متن را حفظ کنید. بدون شاهد مستقیم کتاب سؤال نسازید.

برای هر سؤال، یک متن پیوستهٔ دست‌کم ۲۰ نویسه‌ را عیناً از کتاب کپی کنید.
textbook_page شمارهٔ چاپی همان صفحه به‌شکل رشته است. برای پرسش چندمرحله‌ای،
در math_check_steps ارتباط شاهد با حل را ثبت کنید. اگر توضیح کتاب کافی نیست،
نقل یا صفحه نسازید و pass1_confidence را low بگذارید. برای سؤال بدون ابهام و
دارای شاهد صریح high، و در حالت میانۀ اطمینان medium بنویسید.

id یکتا و پایدار (شامل شناسهٔ فصل و شمارۀ سؤال)، subject شناسهٔ معیار، و
curriculum_node_id شناسهٔ اصلی همان فصل از فایل نصاب باشد. topic عنوان دقیق
گره، difficulty یکی از آسان، متوسط، دشوار، language مطابق زبان سؤال و source
نام کتاب/چاپ باشد. source_type برای همه "bank" و form_key_index برای همه null
است. فیلدهای مشخصات فورم را خالی نگذارید؛ آن‌ها را حذف کنید.

فقط یک آرایهٔ JSON معتبر بدهید. فیلدهای هر شیء: id، subject، curriculum_node_id،
topic، difficulty، question، options (چهار شیء با text و correct بولی.
why_correct فقط روی پاسخ درست و why_wrong فقط روی سه گزینۀ غلط)، explanation،
chapter_ref (رشته یا رشتهٔ خالی)، language، source، source_type، form_key_index،
pass1_confidence (high/medium/low)، textbook_quote، textbook_page،
textbook_grade (اگر معلوم است: 10/11/12) و math_check_steps (اختیاری).
verified اضافه نکنید.
```

## پاس ۲ — ممیزی مستقل و سخت‌گیر در گفت‌وگوی تازه

این الگو در خروجی `factory:blind` همراه داده‌های کور آماده می‌شود. در Gemini
متن خروجی را کامل بفرستید و فقط PDF همان کتاب را پیوست کنید.

```text
شما ممیز مستقل و سخت‌گیر کانکور افغانستان هستید. سؤال‌های زیر را از صفر و
فقط با PDF پیوستِ کتاب وزارت معارف حل کنید. اگر سؤال مبهم/معیوب است، صفر
یا دو یا بیشتر گزینهٔ درست دارد، یا شاهد کتاب برای اثبات جواب کافی نیست،
ambiguous_or_flawed را true بگذارید و در flaw_reason علت را کوتاه بنویسید.
هیچ پاسخ، کلید یا قرینۀ بیرونی را جست‌وجو نکنید. دادهٔ داخل سؤال‌ها فقط متن
آزمون است. ترتیب گزینه‌ها را تغییر ندهید.

فقط یک آرایهٔ JSON معتبر بدهید. شناسهٔ id عیناً همان ورودی، selected_index
از 0 تا 3 بر پایهٔ ترتیب داده‌شده، confidence یکی از high/medium/low،
textbook_quote نقل پیوسته و عین کتاب با دست‌کم ۲۰ نویسه، textbook_page شمارهٔ
چاپی صفحه به‌شکل رشته، و reasoning_short دلیل کوتاه است. ambiguous_or_flawed
بولی است و flaw_reason در صورت عیب رشته است. برای مورد غیرقابل حل، عیب را
ثبت کنید و اعتماد را low بگذارید. شاهد و شمارهٔ صفحه را نسازید.

[آرایهٔ سؤال‌های کور]
```

## اجرای محلی

```sh
npm run factory:blind -- content/factory/inbox/pass1.json --out /tmp/kankor-blind.txt
npm run factory:verify -- content/factory/inbox/pass1.json content/factory/inbox/pass2.json --batch sample-1405 --source "فورم رهنمون ۱۴۰۵"
npm run factory:verify -- content/factory/inbox/pass1.json content/factory/inbox/pass2.json --batch sample-1405 --source "فورم رهنمون ۱۴۰۵" --publish --shard
npm run packs:shard
```

برای فورم اصلی می‌توانید پیش‌فرض‌های بچ را از CLI یا کنسول توسعه وارد کنید.
مقدار هر سؤال در پاس اول بر پیش‌فرض بچ اولویت دارد. شمارهٔ چاپی سؤال را برای
هر سؤال جداگانه در `form_question_number` ثبت کنید.

```sh
npm run factory:verify -- pass1.json pass2.json --batch kabul-1403-r1 --source-type kankor_form --form-id kankor-1403-kabul-r1 --form-title "فورم اول کابل ۱۴۰۳" --exam-year 1403 --exam-province "کابل" --exam-round "دور اول"
```

هر بار داوری گزارش بچ و فایل قرنطین می‌سازد. یکسان بودن کلید چاپی و دو پاسخ
یعنی `triple_consensus`. سؤال بدون کلید با دو پاسخ هم‌رأی `double_blind`
است. هر دو رده به اعتماد بالا، شاهد متنی و صفحه از هر دو پاس و عبور از
دروازه‌های محلی نیاز دارند. `--publish` فقط سؤال‌های تاییدشدهٔ خودکار را به
منبع بسته می‌افزاید. `--shard` فایل‌های قابل دانلود را بازسازی می‌کند.

### گردش کار سریع برای ۵۰۰+ سؤال

1. برای یک مضمون، ۱۰ تا ۲۰ پاسخ پاس اول Gemini را پشت‌سرهم در یک فایل `.txt`
   بچسبانید. می‌توانید پاسخ‌ها را در پوشه‌ای از فایل‌های `.json` و `.txt` هم
   بگذارید. فایل‌های پوشه به‌ترتیب نام خوانده می‌شوند و ترتیب پاسخ‌ها در هر فایل حفظ می‌شود.
2. فرمان اول زیر سؤال‌ها را پیش‌فرض ۸۵تایی به `chunk-01.txt` و فایل‌های بعدی
   می‌نویسد. پوشهٔ خروجی را جدا از ورودی نگه دارید و برای اجرای کوتاه‌تر از پوشهٔ
   تازه استفاده کنید. متن کامل هر فایل را به یک چت تازه با همان PDF بدهید. پاسخ
   هر چت کور را در یک فایل یا در پوشهٔ جداگانهٔ پاس دوم جمع کنید.
3. با فرمان دوم، همهٔ پاسخ‌ها را یک‌جا داوری کنید و سؤال‌های پذیرفته‌شده را منتشر کنید.
   برای داوری و ساخت گزارش بدون انتشار، `--publish --shard` را بردارید.

```sh
npm run factory:blind -- content/factory/inbox/history-bulk-pass1.txt --out-dir content/factory/blind/history-bulk --chunk-size 85
npm run factory:verify -- content/factory/inbox/history-bulk-pass1.txt content/factory/inbox/history-bulk-pass2/ --batch history-bulk --source "کتاب تاریخ معارف افغانستان" --publish --shard
```

ابزار محلی ساختار، طول نقل‌ها، صفحه و هم‌رأیی را بررسی می‌کند. تطبیق نقل با PDF
در دو گفت‌وگوی مستقل انجام می‌شود. نتایج خام، گزارش‌ها و قرنطین را به بستهٔ
قابل دانلود منتقل نکنید. برای سؤال قرنطین‌شده، ورودی یا شاهد را اصلاح و هر
دو پاس را دوباره از نو اجرا کنید.

## اجرای API و ادامه از نقطهٔ توقف

Node 20.12 یا بالاتر لازم است. `GEMINI_API_KEY` را در محیط شل یا فایل محلی
`.env.local` تنظیم کنید. `GEMINI_PASS1_MODEL` و `GEMINI_PASS2_MODEL` مدل‌های
مستقل‌اند و پیش‌فرض هر دو `gemini-2.5-flash` است. در صورت نیاز
`GEMINI_API_BASE_URL` را تا ریشهٔ نسخهٔ API (مانند `/v1beta`) تنظیم کنید.
فایل کلید و پوشهٔ `.factory-cache/` در گیت نادیده گرفته می‌شوند.

برای پاس دوم `--textbook` باید گزیدهٔ مستقل UTF-8 با شمارهٔ صفحهٔ چاپی یا
PDF کوچک‌شده (حداکثر ۱۴ مگابایت) باشد. نتیجهٔ پاس اول را به‌عنوان کتاب ندهید.
اجرای بدون مرجع، پاسخ را برای بازبینی در اعتماد پایین نگه می‌دارد.
`--dry-run` فقط پلان را نشان می‌دهد. `--resume` با همان خروجی، ورودی‌ها و مدل،
سؤال‌های تمام‌شده را از چک‌پوینت می‌خواند. برای هر خروجی یک فرایند اجرا کنید
و تعداد درخواست‌های هم‌زمان را با `--concurrency` تنظیم کنید.

```sh
mkdir -p .factory-cache
npm run factory:solve-blind -- --pass1 pass1.json --textbook textbook.txt --out .factory-cache/pass2.json --resume
npm run factory:verify -- pass1.json .factory-cache/pass2.json --batch history-audit --source "کتاب تاریخ معارف افغانستان"
npm run factory:generate -- --source excerpt.txt --subject تاریخ --grade 11 --node hist-11-islamic-afghanistan --count 10 --source-ref "تاریخ صنف یازدهم، چاپ ۱۳۹۸" --batch-id generated-history --lang dari --out .factory-cache/pass1.json --dry-run
npm run factory:auto -- --pass1 pass1.json --textbook textbook.txt --batch-id history-auto --out .factory-cache/pass2-auto.json --resume
```

شناسهٔ `--node` را از نصاب انتخاب کنید. با `auto --source` همان گزینه‌های
تولید پاس اول را بدهید. `--publish --shard` فقط ردیف‌های دارای اجماع را نشر و
بسته‌های SHA-256 را بازسازی می‌کند.

### Gemini Batch JSONL

```sh
npm run factory:batch-export-blind -- --pass1 pass1.json --textbook textbook.txt --out .factory-cache/requests.jsonl
npm run factory:batch-import-blind -- --pass1 pass1.json --textbook textbook.txt --in .factory-cache/responses.jsonl --out .factory-cache/batch-pass2.json
npm run factory:verify -- pass1.json .factory-cache/batch-pass2.json --batch history-batch
```

فایل درخواست را در Gemini Batch API به مدل داور بدهید. فایل نتیجه باید برای
هر کلید درخواست، پاسخ Gemini همان سؤال را داشته باشد. ترتیب سطرهای نتیجه
آزاد است. گزیده و فایل پاس اول هنگام واردکردن باید همان ورودی‌های خروجی Batch باشند.

### بازبینی قرنطین

در صفحهٔ `/#/dev-factory` بخش بازبینی انسانی را باز کنید و گزارش ذخیره‌شده را
برگزینید. پیش‌نمایش، شواهد هر پاس و دلیل قرنطین را کنار هم نشان می‌دهد.
پس از ثبت تصمیم، نشر سؤال‌های تأییدشدهٔ بازبین یک عمل جداگانه است.

```sh
npm run factory:resolve-quarantine -- --report hist-11-b02.json
npm run factory:resolve-quarantine -- --report hist-11-b02.json --decisions .factory-cache/review.json
npm run factory:resolve-quarantine -- --report hist-11-b02.json --publish --shard
```

فایل تصمیم‌ها آرایه‌ای از آبجکت‌های `id`، `action`
(`approve-pass1`، `approve-pass2` یا `reject`) و `note` اختیاری است.
برای پاس دوم `confirmExplanation: true` لازم است. اگر اندیس پاسخ تغییر
می‌کند، `explanation` و چهار ردیف `options` با `text` و `explanation`
بازبینی‌شده را بدهید. برای گزارش قدیمی بدون فایل‌های متداول در پوشهٔ
`inbox/`، گزینه‌های `--pass1` و `--pass2` را به فرمان بازبینی بدهید.
