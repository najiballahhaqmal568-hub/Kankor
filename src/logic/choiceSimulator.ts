import type { CutoffProgram } from '../data/cutoffs';

export const MAX_CHOICES = 5;
export const MIN_HYPOTHETICAL_SCORE = 150;
export const MAX_HYPOTHETICAL_SCORE = 360;
export const CUTOFF_MARGIN = 12;
const NARROW_ADMISSION_COUNT = 20;

type SafetyLevel = 'incomplete' | 'high_risk' | 'tight' | 'balanced';
type HistoricalBand = 'above_1405' | 'borderline' | 'below_1405';

function scoreDifference(score: number, cutoff: number): number {
  // Keep the precision of the supplied values without rounding a near-boundary score into another band.
  const places = (value: number) => value.toString().split('.')[1]?.length ?? 0;
  return Number((score - cutoff).toFixed(Math.max(places(score), places(cutoff))));
}

export function analyzeChoicePortfolio(selectedPrograms: readonly CutoffProgram[]) {
  const count = selectedPrograms.length;
  const cutoffs = selectedPrograms.map(({ cutoff }) => cutoff);
  const minCutoff = count ? Math.min(...cutoffs) : undefined;
  const maxCutoff = count ? Math.max(...cutoffs) : undefined;
  const spread = minCutoff !== undefined && maxCutoff !== undefined ? scoreDifference(maxCutoff, minCutoff) : 0;
  const orderWarnings: [earlier: number, later: number][] = [];
  for (const [later, cutoff] of cutoffs.entries()) {
    for (let earlier = 0; earlier < later; earlier++) {
      if (cutoff > cutoffs[earlier]) orderWarnings.push([earlier, later]);
    }
  }

  let safetyLevel: SafetyLevel = 'incomplete';
  if (count >= 3 && minCutoff !== undefined) {
    if (spread < 15 && minCutoff >= 260) safetyLevel = 'high_risk';
    else if (spread < 25 && minCutoff >= 220) safetyLevel = 'tight';
    else safetyLevel = 'balanced';
  }

  return { count, minCutoff, maxCutoff, spread, safetyLevel, orderWarnings,
    narrowSeatIds: selectedPrograms.filter((program) => program.count <= NARROW_ADMISSION_COUNT).map(({ id }) => id) };
}

export function suggestedSafetyPrograms(
  allPrograms: readonly CutoffProgram[], selectedPrograms: readonly CutoffProgram[], limit = MAX_CHOICES,
): CutoffProgram[] {
  if (!selectedPrograms.length) return [];
  const minCutoff = Math.min(...selectedPrograms.map(({ cutoff }) => cutoff));
  const selectedIds = new Set(selectedPrograms.map(({ id }) => id));
  const preferredFields = new Set(selectedPrograms.slice(0, 2).map(({ field }) => field));
  return allPrograms.filter(({ id, cutoff }) => {
    const gap = scoreDifference(minCutoff, cutoff);
    return !selectedIds.has(id) && gap >= 15 && gap <= 50;
  })
    .sort((a, b) => Number(preferredFields.has(b.field)) - Number(preferredFields.has(a.field)) ||
      b.cutoff - a.cutoff || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit));
}

export function evaluateHypotheticalScore(
  score: number, allPrograms: readonly CutoffProgram[], selectedPrograms: readonly CutoffProgram[], margin = CUTOFF_MARGIN,
) {
  function compareProgram(program: CutoffProgram): { programId: string; difference: number; status: HistoricalBand } {
    const difference = scoreDifference(score, program.cutoff);
    const status = difference >= margin ? 'above_1405' : difference <= -margin ? 'below_1405' : 'borderline';
    return { programId: program.id, difference, status };
  }

  const counts: Record<HistoricalBand, number> = { above_1405: 0, borderline: 0, below_1405: 0 };
  for (const program of allPrograms) counts[compareProgram(program).status]++;
  return { aboveCutoffCount: counts.above_1405, borderlineCount: counts.borderline, belowCutoffCount: counts.below_1405,
    choices: selectedPrograms.map(compareProgram) };
}
