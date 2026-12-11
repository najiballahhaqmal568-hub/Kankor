import { subjectLabels as dariSubjects } from '../data/locales/fa-AF';
import { subjectLabels as pashtoSubjects } from '../data/locales/ps-AF';
import type { Attempt } from '../data/schema';
import { PUBLIC_DOWNLOAD_URL } from './appShare';
import { faDuration, faNum, faPercent } from './format';
import { t, type AppLang, type TranslationKey } from './i18n';
import { challengeDateRange, isChallengeId } from './weeklyChallenge';

export const RESULT_CARD_WIDTH = 1080;
export const RESULT_CARD_HEIGHT = 1350;

const modeTitles: Record<Attempt['mode'], TranslationKey> = {
  full: 'exam.full', subject: 'exam.subject', custom: 'exam.custom',
  diagnostic: 'diagnostic.title', form: 'forms.title', weekly: 'weekly.title',
  duel: 'duel.reportTitle', teacher: 'teacher.reportTitle',
};

export function resultCardDetails(attempt: Attempt, lang: AppLang, averageSec?: number) {
  const title = t(modeTitles[attempt.mode], undefined, lang);
  const edition = attempt.mode === 'weekly' && isChallengeId(attempt.challengeId)
    ? challengeDateRange(attempt.challengeId, lang) : '';
  const total = Math.max(0, attempt.total);
  const score = Math.max(0, Math.min(total, attempt.score));
  const percent = faPercent(total > 0 ? score / total : 0, lang);
  const count = t('shareResult.count', { correct: faNum(score, lang), total: faNum(total, lang) }, lang);
  const brand = t('app.documentTitle', undefined, lang);
  const labels: Readonly<Record<string, string>> = lang === 'ps-AF' ? pashtoSubjects : dariSubjects;
  const strongest = attempt.perSubject.filter(({ subject, total }) =>
    total > 0 && Object.prototype.hasOwnProperty.call(labels, subject),
  ).sort((a, b) => b.correct / b.total - a.correct / a.total || b.total - a.total)[0];
  const subject = strongest
    ? t('shareResult.subject', {
      subject: labels[strongest.subject],
      accuracy: faPercent(strongest.correct / strongest.total, lang),
    }, lang) : '';
  const pace = averageSec !== undefined && Number.isFinite(averageSec) && averageSec >= 0
    ? t('shareResult.pace', { duration: faDuration(Math.round(averageSec), lang) }, lang) : '';
  return { brand, title, edition, percent, count, subject, pace, url: PUBLIC_DOWNLOAD_URL };
}

type CardDetails = ReturnType<typeof resultCardDetails>;

export function resultCardSummary(card: CardDetails): string {
  return [card.brand, card.title, card.edition, card.percent, card.count, card.pace, card.subject, card.url]
    .filter(Boolean).join('\n');
}

export async function renderResultCard(
  card: CardDetails,
  canvas = document.createElement('canvas'),
): Promise<Blob> {
  const fonts = canvas.ownerDocument.fonts;
  if (fonts) await Promise.allSettled([fonts.load('400 40px Vazirmatn'), fonts.load('700 80px Vazirmatn')]);
  canvas.width = RESULT_CARD_WIDTH;
  canvas.height = RESULT_CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');

  const ctx = context;
  ctx.fillStyle = '#f5f5f2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1b4d3e';
  ctx.fillRect(0, 0, canvas.width, 390);
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';

  function text(value: string, y: number, size: number, color: string, weight = 400) {
    ctx.font = `${weight} ${size}px Vazirmatn, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(value, 996, y, 912);
  }

  text(card.brand, 125, 44, '#e1efe8');
  text(card.title, 235, 70, '#ffffff', 700);
  if (card.edition) text(card.edition, 315, 42, '#e1efe8');
  text(card.percent, 676, 168, '#1b4d3e', 700);
  text(card.count, 800, 54, '#172420', 700);
  if (card.pace) text(card.pace, 920, 44, '#36544a');
  if (card.subject) text(card.subject, card.pace ? 1010 : 920, 44, '#36544a');
  ctx.fillStyle = '#d4e3dc';
  ctx.fillRect(84, 1140, 912, 2);
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.font = '32px sans-serif';
  ctx.fillStyle = '#1b4d3e';
  ctx.fillText(card.url, canvas.width / 2, 1235, 912);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG unavailable')), 'image/png');
  });
}
