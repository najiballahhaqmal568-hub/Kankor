import type { SubjectResult } from '../data/schema';

/** Compare accuracy inside this exam only. Equal results don't imply a weaker subject. */
export function reportSummary(rows: readonly SubjectResult[]) {
  const ranked = rows.filter(row => row.total > 0 && row.correct + row.wrong > 0)
    .map(row => ({ ...row, ratio: row.correct / row.total }))
    .sort((a, b) => b.ratio - a.ratio || b.total - a.total);
  const best = ranked[0];
  const last = ranked[ranked.length - 1];
  const different = best && last.ratio < best.ratio;
  return {
    strongest: different ? best : undefined,
    practice: different ? ranked.find(row => row.ratio === last.ratio) : undefined,
    single: ranked.length === 1 ? best : undefined,
    wrong: rows.reduce((sum, row) => sum + row.wrong, 0),
    unanswered: rows.reduce((sum, row) => sum + row.unanswered, 0),
  };
}
