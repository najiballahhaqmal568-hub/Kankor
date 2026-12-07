import source from '../../kankor_1405_cutoffs.json';

export interface CutoffProgram {
  id: string;
  program: string;
  field: string;
  count: number;
  cutoff: number;
  top: number;
  avg: number;
}

export interface CutoffsDataset {
  year: number;
  source: string;
  note: string;
  stats: { total_takers_general: number; passed_public_uni: number; pass_rate_pct: number };
  programs: CutoffProgram[];
}

function normalizeName(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ـ\u064B-\u065F\u0670]/g, '')
    .replace(/[\u200C\u200D\s]+/g, ' ')
    .trim();
}

/** Derive IDs from the program identity so new scores or row order cannot change them. */
function programId(field: string, program: string): string {
  const identity = JSON.stringify([normalizeName(field), normalizeName(program)]);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(identity)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return `program-${hash.toString(36)}`;
}

const programsById = new Map<string, CutoffProgram>();
const programsByField = new Map<string, CutoffProgram[]>();
const programs = source.programs.map((row) => {
  const id = programId(row.field, row.program);
  if (programsById.has(id)) throw new Error(`شناسهٔ تکراری رشته: ${row.field}، ${row.program}`);
  const program: CutoffProgram = { ...row, id };
  programsById.set(id, program);
  const fieldKey = normalizeName(program.field);
  const group = programsByField.get(fieldKey);
  if (group) group.push(program);
  else programsByField.set(fieldKey, [program]);
  return program;
});

function comparePrograms(a: CutoffProgram, b: CutoffProgram): number {
  return b.cutoff - a.cutoff || a.program.localeCompare(b.program, 'fa') || a.id.localeCompare(b.id);
}

for (const group of programsByField.values()) group.sort(comparePrograms);
const rankedPrograms = [...programs].sort(comparePrograms);
const searchNames = new Map(programs.map(({ id, program, field }) => [id, normalizeName(`${program} ${field}`)]));

export const CUTOFFS_1405: CutoffsDataset = { ...source, programs };
export const CUTOFF_FIELDS: readonly string[] = [...new Set(programs.map(({ field }) => field))]
  .sort((a, b) => a.localeCompare(b, 'fa'));

export const CUTOFF_DISCLAIMER_DARI =
  'این نمره‌ها از نتایج قبولی عمومی کانکور سال ۱۴۰۵ است و سهمیه‌های ولایتی را شامل نمی‌شود. نمره‌های قبولی هر سال تغییر می‌کند و قبولی را تضمین نمی‌کند.';

export function getCutoffProgram(id: string): CutoffProgram | undefined {
  return programsById.get(id);
}

export function getProgramsByField(field: string): CutoffProgram[] {
  return [...(programsByField.get(normalizeName(field)) ?? [])];
}

export function searchCutoffPrograms(query: string, field?: string): CutoffProgram[] {
  const terms = normalizeName(query).split(' ').filter(Boolean);
  const scope = field === undefined ? rankedPrograms : programsByField.get(normalizeName(field)) ?? [];
  return scope.filter(({ id }) => terms.every((term) => searchNames.get(id)?.includes(term)));
}
