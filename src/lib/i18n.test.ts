import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CUTOFF_DISCLAIMER_DARI, CUTOFF_FIELDS } from '../data/cutoffs';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import { ALL_FIELD_WEIGHT_PROFILES } from '../data/fieldWeights';
import * as dari from '../data/locales/fa-AF';
import * as pashto from '../data/locales/ps-AF';
import { faDate, faDuration, faNum, faPercent } from './format';
import { getLang, initLang, setLang, subscribeLang, t, type AppLang } from './i18n';

const STORAGE_KEY = 'kankor-lang';

function placeholders(message: string): Set<string> {
  return new Set([...message.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map(([, name]) => name));
}

function expectLabels(labels: Readonly<Record<string, string>>, canonicalKeys: readonly string[]): void {
  expect(Object.keys(labels).sort()).toEqual([...canonicalKeys].sort());
  for (const key of canonicalKeys) expect(labels[key].trim(), key).not.toBe('');
}

describe('offline dictionaries', () => {
  it('has a non-empty translation and the same placeholders for every key', () => {
    expect(Object.keys(pashto.psAF).sort()).toEqual(Object.keys(dari.faAF).sort());
    for (const key of Object.keys(dari.faAF) as dari.TranslationKey[]) {
      expect(dari.faAF[key].trim(), key).not.toBe('');
      expect(pashto.psAF[key].trim(), key).not.toBe('');
      expect(placeholders(pashto.psAF[key]), key).toEqual(placeholders(dari.faAF[key]));
    }
    expect(dari.faAF['goal.cutoffDisclaimer']).toBe(CUTOFF_DISCLAIMER_DARI);
  });

  it('keeps internal labels out of the learner copy and formats step numbers in both languages', () => {
    const internalLabels = /\b(?:DNA|ROI|SOS|Blackout|OMR)\b|دوئل|کالبدشکافی|زنگ‌زدگی|نردبان سرنخ|کتابچهٔ بقا/i;
    for (const [lang, messages] of [['fa-AF', dari.faAF], ['ps-AF', pashto.psAF]] as const) {
      expect(Object.values(messages).filter((value) => internalLabels.test(value))).toEqual([]);
      expect(t('guide.stepTitle', { step: faNum(2, lang), title: t('hint.concept', undefined, lang) }, lang)).toContain('۲');
    }
  });

  it('labels every canonical subject, difficulty, and cutoff field in both locales', () => {
    const subjects = [...new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject))];
    const difficulties = ['آسان', 'متوسط', 'دشوار'];
    expect(subjects).toHaveLength(10);
    expect(CUTOFF_FIELDS).toHaveLength(13);
    for (const locale of [dari, pashto]) {
      expectLabels(locale.subjectLabels, subjects);
      expectLabels(locale.difficultyLabels, difficulties);
      expectLabels(locale.fieldLabels, CUTOFF_FIELDS);
    }

    expectLabels(dari.titleDari, [...CUTOFF_FIELDS, 'default']);
    expectLabels(pashto.titlePashto, [...CUTOFF_FIELDS, 'default']);
    expect(dari.titleDari).toEqual(Object.fromEntries(ALL_FIELD_WEIGHT_PROFILES.map(
      ({ field, titleDari }) => [field, titleDari],
    )));
    expect(pashto.subjectLabels['علوم دینی']).toBe('دیني علوم');
    expect(pashto.titlePashto['انجنیری']).toBe('راتلونکی انجنیر');
  });
});

describe('language preferences and formatting', () => {
  const values = new Map<string, string>();
  const root = { lang: '', dir: '' };

  beforeEach(() => {
    values.clear();
    root.lang = '';
    root.dir = '';
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    });
    vi.stubGlobal('document', { documentElement: root });
    initLang();
  });

  afterEach(() => {
    values.clear();
    initLang();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('applies the stored Pashto preference and keeps RTL on startup', () => {
    values.set(STORAGE_KEY, 'ps-AF');
    expect(initLang()).toBe('ps-AF');
    expect(getLang()).toBe('ps-AF');
    expect(root).toEqual({ lang: 'ps-AF', dir: 'rtl' });
  });

  it('defaults to Dari when the stored value is absent or invalid', () => {
    expect(getLang()).toBe('fa-AF');
    for (const invalid of ['ps', 'fa-IR', 'PS-AF', ' ps-AF', '']) {
      values.set(STORAGE_KEY, invalid);
      expect(initLang()).toBe('fa-AF');
    }
    expect(root).toEqual({ lang: 'fa-AF', dir: 'rtl' });
  });

  it('persists validated changes and notifies only subscribed listeners', () => {
    const listener = vi.fn<(lang: AppLang) => void>();
    const unsubscribe = subscribeLang(listener);

    try {
      setLang('ps-AF');
      expect(values.get(STORAGE_KEY)).toBe('ps-AF');
      expect(root).toEqual({ lang: 'ps-AF', dir: 'rtl' });
      expect(listener).toHaveBeenLastCalledWith('ps-AF');

      setLang('invalid' as AppLang);
      expect(getLang()).toBe('fa-AF');
      expect(values.get(STORAGE_KEY)).toBe('fa-AF');
      expect(listener).toHaveBeenLastCalledWith('fa-AF');
    } finally {
      unsubscribe();
    }

    setLang('ps-AF');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps the active locale when storage reads and writes fail', () => {
    const blocked = () => { throw new Error('Storage unavailable'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    setLang('ps-AF');
    expect(getLang()).toBe('ps-AF');
    expect(initLang()).toBe('ps-AF');
    expect(root).toEqual({ lang: 'ps-AF', dir: 'rtl' });
    vi.stubGlobal('localStorage', { getItem: () => null });
  });

  it('interpolates named variables in the active or explicitly selected locale', () => {
    setLang('ps-AF');
    expect(t('common.position', { current: 0, total: '۴' })).toBe('له ۴ څخه 0');
    expect(t('common.position', { current: '۲', total: '۴' }, 'fa-AF')).toBe('۲ از ۴');
    expect(t('common.position', { current: '$&{total}' })).toBe('له {total} څخه $&{total}');
    expect(t('common.position', Object.create({ current: '۲' }))).toBe('له {total} څخه {current}');
  });

  it('keeps Eastern digits and the existing clock format, with localized duration units when requested', () => {
    expect(faNum('12٠٣', 'ps-AF')).toBe('۱۲۰۳');
    expect(faPercent(0.75, 'ps-AF')).toBe('۷۵٪');
    expect(faDuration(65)).toBe('۱:۰۵');
    expect(faDuration(3665, 'fa-AF')).toBe('۱ ساعت، ۱ دقیقه، ۵ ثانیه');
    expect(faDuration(125, 'ps-AF')).toBe('۲ دقیقې، ۵ ثانیې');
    expect(faDuration(-1, 'ps-AF')).toBe('۰ ثانیې');

    setLang('ps-AF');
    expect(faDuration(3665, undefined, 'words')).toBe('۱ ساعت، ۱ دقیقې، ۵ ثانیې');
    expect(faDuration(3665)).toBe('۱:۰۱:۰۵');
  });

  it('uses the active locale for Persian calendar dates and accepts explicit overrides', () => {
    const ts = Date.UTC(2026, 2, 21);
    const options = { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' } as const;

    expect(faDate(ts, options)).toContain('حمل');
    setLang('ps-AF');
    expect(faDate(ts, options)).toContain('وری');
    expect(faDate(ts, options)).toContain('۱۴۰۵');
    expect(faDate(ts, options, 'fa-AF')).toContain('حمل');
    expect(faDate(ts, 'ps-AF')).toBe(faDate(ts));
  });

  it('falls back to Dari Persian calendar dates when Pashto Intl data is unavailable', () => {
    vi.spyOn(Intl.DateTimeFormat, 'supportedLocalesOf').mockReturnValueOnce([]);
    expect(faDate(Date.UTC(2026, 2, 21), { month: 'long', timeZone: 'UTC' }, 'ps-AF')).toBe('حمل');
  });
});
