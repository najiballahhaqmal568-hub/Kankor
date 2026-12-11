import { SM2_DAY_MS } from '../logic/sm2';
import { faDuration, faNum } from './format';
import { t, type AppLang } from './i18n';

export function formatSm2Interval(delayMs: number, lang: AppLang): string {
  if (delayMs <= 0) return t('review.intervalToday', undefined, lang);
  const days = delayMs / SM2_DAY_MS;
  if (Number.isInteger(days) && days % 7 === 0) {
    return t('review.intervalWeeks', { count: faNum(days / 7) }, lang);
  }
  if (days === 1) return t('review.intervalDay', { count: faNum(days) }, lang);
  if (Number.isInteger(days)) return t('review.intervalDays', { count: faNum(days) }, lang);
  return faDuration(delayMs / 1000, lang);
}
