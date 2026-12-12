export const CALC_CATEGORIES = [
  'decimal_roots', 'powers_of_ten', 'logs_exponents', 'trig_angles', 'units_chem', 'fast_percent_digits',
] as const;
export type CalcCategory = typeof CALC_CATEGORIES[number];

export const CALC_ROUND_SIZE = 10;
export const CALC_PACE_TARGET_SECONDS = 60;

const categoryByNode = new Map<string, CalcCategory>([
  ['math-10-trigonometry', 'trig_angles'],
  ['math-10-logarithms', 'logs_exponents'],
  ['phys-10-measurement', 'units_chem'],
  ['chem-11-solutions', 'units_chem'],
]);

export function calcCategoryForNode(nodeId: string): CalcCategory {
  return categoryByNode.get(nodeId) ?? 'fast_percent_digits';
}

export interface CalcClubRecord {
  category: CalcCategory;
  correct: number;
  elapsedMs: number;
}

export function isCalcClubRecord(value: unknown): value is CalcClubRecord {
  if (!value || typeof value !== 'object') return false;
  const { category, correct, elapsedMs } = value as Record<string, unknown>;
  return CALC_CATEGORIES.some((candidate) => candidate === category) &&
    typeof correct === 'number' && Number.isSafeInteger(correct) && correct >= 0 && correct <= CALC_ROUND_SIZE &&
    typeof elapsedMs === 'number' && Number.isSafeInteger(elapsedMs) && elapsedMs >= 0;
}

export function isCalcClubRecordList(value: unknown): value is CalcClubRecord[] {
  return Array.isArray(value) && value.length <= CALC_CATEGORIES.length &&
    Array.from(value).every(isCalcClubRecord) && new Set(value.map(({ category }) => category)).size === value.length;
}
