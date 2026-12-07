import { getLang, t, type AppLang, type TranslationKey } from './i18n';

/** تبدیل ارقام لاتین و عربی به ارقام دری/پشتو */
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function faNum(value: number | string, _lang?: AppLang): string {
  return String(value).replace(/[0-9٠-٩]/g, (digit) => FA_DIGITS[digit <= '9' ? Number(digit) : ARABIC_DIGITS.indexOf(digit)]);
}

/** درصد با ارقام دری، مثلاً «۷۵٪» */
export function faPercent(ratio: number, lang?: AppLang, fractionDigits = 0): string {
  const percent = ratio * 100;
  const display = fractionDigits ? percent.toFixed(fractionDigits).replace('.', '٫') : Math.round(percent);
  return `${faNum(display, lang)}٪`;
}

type DurationStyle = 'clock' | 'words';

/** Existing callers keep the clock. Passing a language selects unit labels by default. */
export function faDuration(totalSec: number, lang?: AppLang, style: DurationStyle = lang ? 'words' : 'clock'): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  if (style === 'words') {
    const locale = lang ?? getLang();
    const parts: string[] = [];
    const units: ReadonlyArray<readonly [number, TranslationKey]> = [
      [h, 'common.hour'],
      [m, 'common.minute'],
      [sec, 'common.second'],
    ];
    for (const [value, unit] of units) {
      if (value) parts.push(`${faNum(value, locale)} ${t(unit, undefined, locale)}`);
    }
    return parts.join('، ') || `۰ ${t('common.second', undefined, locale)}`;
  }

  const two = (n: number) => String(n).padStart(2, '0');
  return faNum(h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`, lang);
}

const defaultDateOptions: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

/** تاریخ خوانا به تقویم هجری شمسی (پشتیبانی بومی مرورگر) */
export function faDate(ts: number, options?: Intl.DateTimeFormatOptions, lang?: AppLang): string;
export function faDate(ts: number, lang: AppLang): string;
export function faDate(
  ts: number,
  optionsOrLang: Intl.DateTimeFormatOptions | AppLang = defaultDateOptions,
  lang: AppLang = getLang(),
): string {
  const options = typeof optionsOrLang === 'string' ? defaultDateOptions : optionsOrLang;
  const locale = typeof optionsOrLang === 'string' ? optionsOrLang : lang;
  const preferred = `${locale}-u-ca-persian`;
  const formatter = new Intl.DateTimeFormat(
    Intl.DateTimeFormat.supportedLocalesOf(preferred).length ? preferred : 'fa-AF-u-ca-persian',
    options,
  );
  return faNum(formatter.format(ts), locale);
}
