import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const groups = {
  core: 'بانک پایه',
  pack: 'بسته‌های نشرشده',
  pilot: 'سؤال‌های آزمایشی',
  lesson: 'خلاصه‌های درس',
};

const statuses = {
  eligible: 'واجد شرایط',
  review: 'نیازمند بازبینی',
  quarantine: 'قرنطین',
  reject: 'رد شده',
};

const number = new Intl.NumberFormat('fa-AF', { numberingSystem: 'arabext' });
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

const localRequire = createRequire(import.meta.url);
const fontDirectory = dirname(localRequire.resolve('vazirmatn/package.json'));
const font = readFileSync(join(fontDirectory, 'fonts/webfonts/Vazirmatn[wght].woff2')).toString('base64');
const fontLicense = readFileSync(join(fontDirectory, 'OFL.txt'), 'utf8');
const tokens = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

function statusChip(status) {
  return `<span class="pill ${escapeHtml(status)}">${escapeHtml(statuses[status])}</span>`;
}

function groupCard(group, rows) {
  const counts = Object.fromEntries(Object.keys(statuses).map((status) => [status, 0]));
  let activeCount = 0;
  for (const row of rows) {
    counts[row.status] += 1;
    if (row.active) activeCount += 1;
  }
  const hasLegacyStatus = group === 'core' || group === 'pack';
  return `<section class="card summary-card ${group === 'pilot' ? 'pilot' : ''}">
    <div class="summary-title"><h3>${groups[group]}</h3><strong>${number.format(rows.length)}</strong></div>
    ${hasLegacyStatus ? `<p class="legacy-count"><span class="dot"></span> ${number.format(activeCount)} مورد فعال در اپ</p>` : ''}
    <dl class="status-counts">${Object.entries(counts).map(([status, count]) =>
      `<div><dt>${statusChip(status)}</dt><dd>${number.format(count)}</dd></div>`).join('')}</dl>
  </section>`;
}

function rowCard(row, reasonIndex) {
  const legacy = row.group === 'core' || row.group === 'pack';
  const checks = Object.entries(row.checks);
  return `<li class="card row" data-group="${escapeHtml(row.group)}" data-status="${escapeHtml(row.status)}" data-subject="${escapeHtml(row.subject)}">
    <details>
      <summary>
        <span class="row-meta">
          <span>${escapeHtml(groups[row.group])}</span>
          <span>${escapeHtml(row.subject)}</span>
          ${row.topic ? `<span>${escapeHtml(row.topic)}</span>` : ''}
        </span>
        <span class="question" dir="auto">${escapeHtml(row.question || row.id)}</span>
        <span class="row-badges">
          ${statusChip(row.status)}
          ${legacy && row.active ? '<span class="pill active">فعال در اپ</span>' : ''}
          <span class="row-id"><bdi dir="ltr">${escapeHtml(row.id)}</bdi></span>
        </span>
      </summary>
      <div class="row-detail">
        ${checks.length ? `<dl class="check-list">${checks.map(([name, value]) =>
          `<div><dt><bdi>${escapeHtml(name)}</bdi></dt><dd dir="auto">${escapeHtml(value)}</dd></div>`).join('')}</dl>` : ''}
        ${row.reasons.length ? `<h3>دلایل و اقدام پیشنهادی</h3><ul class="reason-list">${row.reasons.map((code) => {
          const entry = reasonIndex.get(code);
          if (!entry) return `<li><code><bdi>${escapeHtml(code)}</bdi></code></li>`;
          return `<li><a href="#reason-${entry.index}">${escapeHtml(entry.title)}</a> <code><bdi>${escapeHtml(code)}</bdi></code><p>${escapeHtml(entry.action)}</p></li>`;
        }).join('')}</ul>` : '<p>دلیلی برای بازبینی ثبت نشده است.</p>'}
      </div>
    </details>
  </li>`;
}

function sourceCard(source) {
  const pageLabel = (page) => typeof page === 'number' ? number.format(page) : page;
  const pages = Array.isArray(source.pages) ? source.pages.map(pageLabel).join('، ') : pageLabel(source.pages);
  return `<li class="card source">
    <h3 dir="auto">${escapeHtml(source.id)}</h3>
    <dl class="check-list">
      <div><dt>فایل</dt><dd dir="auto">${escapeHtml(source.file)}</dd></div>
      <div><dt>نوع منبع</dt><dd dir="auto">${escapeHtml(source.kind)}</dd></div>
      <div><dt>مجموعهٔ منبع</dt><dd dir="auto">${escapeHtml(source.family)}</dd></div>
      <div><dt>صفحه‌ها</dt><dd dir="auto">${escapeHtml(pages)}</dd></div>
      <div><dt>حدود بررسی</dt><dd>${escapeHtml(source.scope)}</dd></div>
      <div><dt>چک‌سام SHA-256</dt><dd><code><bdi dir="ltr">${escapeHtml(source.sha256)}</bdi></code></dd></div>
    </dl>
  </li>`;
}

function options(labels) {
  return Object.entries(labels).map(([value, label]) =>
    `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
}

const styles = `
  * { box-sizing: border-box; }
  html { scroll-padding-block: 1rem; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font: 1rem/1.7 Vazirmatn, Tahoma, sans-serif;
    overflow-wrap: anywhere;
  }
  a { color: var(--accent-ink); text-underline-offset: .2em; }
  h1, h2, h3, p, dl, dd { margin: 0; }
  h1 { font-size: clamp(1.65rem, 5vw, 2.75rem); line-height: 1.35; }
  h2 { font-size: clamp(1.25rem, 4vw, 1.55rem); }
  h3 { font-size: 1rem; }
  [hidden] { display: none !important; }
  .wrap { max-inline-size: 74rem; margin-inline: auto; padding-inline: clamp(.75rem, 4vw, 2.5rem); }
  header { background: var(--feature-bg); color: var(--feature-text); }
  .hero { padding-block: clamp(1.6rem, 5vw, 3.75rem) 1.25rem; }
  .hero p { color: var(--feature-muted); margin-block-start: .5rem; }
  nav { display: flex; flex-wrap: wrap; gap: .35rem 1.4rem; margin-block-start: 1rem; }
  nav a { color: var(--feature-text); min-block-size: 2.75rem; display: inline-flex; align-items: center; }
  main { padding-block: 1.5rem 3.5rem; }
  main > section + section { margin-block-start: 2.4rem; }
  .caption { margin-block: .35rem .9rem; color: var(--text-2); }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .7rem; }
  .card { min-inline-size: 0; border: 1px solid var(--border); border-radius: .9rem; background: var(--surface); }
  .summary-card { padding: .85rem; border-block-start: 3px solid var(--border-strong); }
  .summary-card.pilot { border-block-start-color: var(--accent); }
  .summary-title { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
  .summary-title strong { font-size: 1.55rem; line-height: 1.3; }
  .legacy-count { font-size: .82rem; color: var(--text-2); margin-block-start: .3rem; }
  .dot { display: inline-block; inline-size: .55em; block-size: .55em; border-radius: 50%; background: var(--accent); }
  .status-counts { display: grid; gap: .3rem; margin-block-start: .75rem; }
  .status-counts > div { display: flex; justify-content: space-between; align-items: center; gap: .25rem; }
  .status-counts dd { font-weight: 650; font-variant-numeric: tabular-nums; }
  .pill { display: inline-block; padding: .05rem .55rem; border-radius: .45rem; font-size: .8rem; font-weight: 650; color: var(--text); background: var(--surface-2); }
  .eligible { color: var(--correct); background: var(--correct-bg); }
  .review { color: var(--warning); background: var(--warning-bg); }
  .quarantine { color: #684396; background: #f1e9fb; }
  .reject { color: var(--wrong); background: var(--wrong-bg); }
  .active { color: var(--accent-ink); background: var(--accent-bg); }
  .filters { display: grid; gap: .7rem; padding: .9rem; margin-block: .75rem; }
  label { min-inline-size: 0; font-weight: 600; }
  input, select, button { font: inherit; min-inline-size: 0; min-block-size: 2.75rem; color: var(--text); }
  input, select {
    display: block;
    inline-size: 100%;
    margin-block-start: .2rem;
    padding: .3rem .6rem;
    border: 1px solid var(--border-strong);
    border-radius: .5rem;
    background: var(--surface);
  }
  button { background: var(--accent-bg); color: var(--accent-ink); border: 1px solid var(--border-strong); border-radius: .5rem; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  header :focus-visible { outline-color: var(--feature-focus); }
  .result-count { color: var(--text-2); font-size: .9rem; margin-block-end: .5rem; }
  .rows, .source-list, .registry { list-style: none; padding: 0; margin: 0; display: grid; gap: .65rem; }
  summary { cursor: pointer; padding: .85rem; }
  summary::marker { color: var(--accent); }
  .row-meta { display: inline-flex; flex-wrap: wrap; gap: .15rem .75rem; font-size: .8rem; color: var(--text-2); }
  .question { display: block; font-weight: 650; margin-block: .25rem .45rem; }
  .row-badges { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .55rem; }
  .row-id { font-size: .78rem; color: var(--text-2); }
  .row-detail { border-block-start: 1px solid var(--border); padding: .85rem; }
  .check-list { display: grid; gap: .4rem; }
  .check-list div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: .5rem; }
  .check-list dt { color: var(--text-2); }
  .row-detail .check-list { margin-block-end: .75rem; }
  .reason-list { padding-inline-start: 1.25rem; margin-block: .4rem 0; }
  .reason-list li + li { margin-block-start: .5rem; }
  .reason-list p, .registry p { color: var(--text-2); }
  .registry li, .source { padding: .85rem; }
  .registry li:target { outline: 2px solid var(--accent); }
  .source-list, .registry { margin-block-start: .75rem; }
  .source h3 { margin-block-end: .3rem; }
  code { font: .84em ui-monospace, monospace; }
  @media (min-width: 40rem) {
    .filters { grid-template-columns: 2fr 1fr 1fr; align-items: end; }
    .source-list, .registry { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (min-width: 57rem) {
    .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .filters { grid-template-columns: 2fr repeat(3, 1fr) auto; }
    button { padding-inline: .75rem; }
  }
`;

const filterScript = `
  const filters = document.getElementById('filters');
  const { search, group, status, subject } = filters.elements;
  const resultCount = document.getElementById('result-count');
  const empty = document.getElementById('empty');
  const number = new Intl.NumberFormat('fa-AF', { numberingSystem: 'arabext' });
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  function normalize(value) {
    return value.normalize('NFKC').toLocaleLowerCase('fa-AF')
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
      .replace(/[٠-٩۰-۹]/g, (digit) => Math.max(arabicDigits.indexOf(digit), persianDigits.indexOf(digit)))
      .replace(/[\\u064b-\\u065f\\u0670]/g, '').replace(/[\\u200c\\u200d]/g, ' ');
  }
  const rows = Array.from(document.querySelectorAll('.row'), (element) => ({
    element,
    searchIndex: normalize(element.textContent),
  }));
  function applyFilters() {
    const terms = normalize(search.value).trim().split(/\\s+/).filter(Boolean);
    let count = 0;
    for (const { element, searchIndex } of rows) {
      const matched = (!group.value || group.value === element.dataset.group)
        && (!status.value || status.value === element.dataset.status)
        && (!subject.value || subject.value === element.dataset.subject)
        && terms.every((term) => searchIndex.includes(term));
      element.hidden = !matched;
      if (matched) count++;
    }
    resultCount.textContent = number.format(count) + ' از ' + number.format(rows.length) + ' مورد';
    empty.hidden = count > 0;
  }
  filters.addEventListener('input', applyFilters);
  filters.addEventListener('submit', (event) => { event.preventDefault(); applyFilters(); });
  filters.addEventListener('reset', () => setTimeout(applyFilters, 0));
  filters.hidden = false;
  applyFilters();
`;

export function renderDashboard({ sources, rows, registry }) {
  const reasonIndex = new Map(registry.map((entry, index) => [entry.code, { ...entry, index }]));
  const subjects = [...new Set(rows.map(({ subject }) => subject).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'fa-AF'));

  return `<!doctype html>
<html lang="fa-AF" dir="rtl" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>گزارش کیفیت محتوای کانکور</title>
  <!-- ${fontLicense} -->
  <style>
    @font-face { font-family: Vazirmatn; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; font-display: swap; }
    ${tokens}
    ${styles}
  </style>
</head>
<body>
  <header>
    <div class="wrap hero">
      <h1>گزارش کیفیت محتوای کانکور</h1>
      <p>بررسی آفلاین سؤال‌ها، خلاصه‌های درس و منابع</p>
      <nav aria-label="بخش‌های گزارش">
        <a href="#overview">خلاصه</a><a href="#items">محتوا</a><a href="#sources">منابع</a><a href="#reasons">راهنمای دلایل</a>
      </nav>
    </div>
  </header>
  <main class="wrap">
    <section id="overview" aria-labelledby="overview-heading">
      <h2 id="overview-heading">خلاصهٔ بررسی</h2>
      <p class="caption">«فعال در اپ» وضعیت بانک و بسته‌های فعلی است. «واجد شرایط» نتیجهٔ بررسی کیفیت است. نشر سؤال‌های آزمایشی تصمیم جداگانهٔ مالک است. «نیازمند بازبینی» به معنی نادرست بودن جواب نیست. داوری‌ها با هوش مصنوعی انجام شده‌اند و تأیید استاد ندارند.</p>
      <div class="grid">${Object.keys(groups).map((group) => groupCard(group, rows.filter((row) => row.group === group))).join('')}</div>
    </section>
    <section id="items" aria-labelledby="items-heading">
      <h2 id="items-heading">بررسی محتوا</h2>
      <form class="filters card" id="filters" aria-label="جست‌وجو و فیلتر محتوا" hidden>
        <label>جست‌وجو <input name="search" type="search" placeholder="شناسه، متن یا دلیل"></label>
        <label>گروه <select name="group"><option value="">همهٔ گروه‌ها</option>${options(groups)}</select></label>
        <label>وضعیت کیفیت <select name="status"><option value="">همهٔ وضعیت‌ها</option>${options(statuses)}</select></label>
        <label>مضمون <select name="subject"><option value="">همهٔ مضمون‌ها</option>${options(Object.fromEntries(subjects.map((subject) => [subject, subject])))}</select></label>
        <button type="reset">پاک کردن فیلترها</button>
      </form>
      <p id="result-count" class="result-count" role="status">${number.format(rows.length)} مورد</p>
      <p id="empty"${rows.length ? ' hidden' : ''}>موردی برای نمایش پیدا نشد.</p>
      <ul class="rows">${rows.map((row) => rowCard(row, reasonIndex)).join('')}</ul>
    </section>
    <section id="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">منابع ثبت‌شده</h2>
      ${sources.length ? `<ul class="source-list">${sources.map(sourceCard).join('')}</ul>` : '<p class="caption">منبعی ثبت نشده است.</p>'}
    </section>
    <section id="reasons" aria-labelledby="reasons-heading">
      <h2 id="reasons-heading">راهنمای دلایل</h2>
      ${registry.length ? `<ul class="registry">${registry.map(({ code, title, action }, index) =>
    `<li id="reason-${index}" class="card"><h3>${escapeHtml(title)}</h3><code><bdi>${escapeHtml(code)}</bdi></code><p>${escapeHtml(action)}</p></li>`).join('')}</ul>` : '<p class="caption">راهنمایی ثبت نشده است.</p>'}
    </section>
  </main>
  <script>${filterScript}</script>
</body>
</html>`;
}
