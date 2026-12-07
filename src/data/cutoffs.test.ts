import { describe, expect, it, vi } from 'vitest';
import raw from '../../kankor_1405_cutoffs.json';
import {
  CUTOFFS_1405, CUTOFF_FIELDS, CUTOFF_DISCLAIMER_DARI, getCutoffProgram,
  getProgramsByField, searchCutoffPrograms,
} from './cutoffs';

describe('1405 cutoffs', () => {
  it('loads all 334 source rows and assigns unique IDs with reliable lookup', () => {
    const { programs, ...metadata } = CUTOFFS_1405;
    const { programs: sourcePrograms, ...sourceMetadata } = raw;
    expect(metadata).toEqual(sourceMetadata);
    expect(programs).toHaveLength(334);
    expect(programs.map(({ id: _id, ...row }) => row)).toEqual(sourcePrograms);
    const ids = programs.map(({ id }) => id);
    expect(new Set(ids).size).toBe(334);
    expect(ids.every((id) => /^program-[a-z0-9]+$/.test(id))).toBe(true);
    for (const program of programs) expect(getCutoffProgram(program.id)).toBe(program);
    expect(getCutoffProgram('unknown')).toBeUndefined();
  });

  it('keeps program IDs stable across changes to source row order and scores', async () => {
    const byName = (programs: typeof CUTOFFS_1405.programs) =>
      new Map(programs.map(({ field, program, id }) => [JSON.stringify([field, program]), id]));
    vi.doMock('../../kankor_1405_cutoffs.json', () => ({
      default: {
        ...raw,
        programs: raw.programs.map((program) => ({ ...program, cutoff: program.cutoff - 1 })).reverse(),
      },
    }));
    vi.resetModules();
    try {
      const loaded = await import('./cutoffs');
      expect(byName(loaded.CUTOFFS_1405.programs)).toEqual(byName(CUTOFFS_1405.programs));
    } finally {
      vi.doUnmock('../../kankor_1405_cutoffs.json');
      vi.resetModules();
    }
  });

  it('covers all 13 fields and returns each group in descending cutoff order', () => {
    expect(CUTOFF_FIELDS).toHaveLength(13);
    expect(CUTOFF_FIELDS).toEqual([...new Set(raw.programs.map((row) => row.field))]
      .sort((a, b) => a.localeCompare(b, 'fa')));
    for (const field of CUTOFF_FIELDS) {
      const group = getProgramsByField(field);
      expect(group.length).toBeGreaterThan(0);
      expect(group.every((row) => row.field === field)).toBe(true);
      expect(group.map((row) => row.cutoff)).toEqual(group.map((row) => row.cutoff).sort((a, b) => b - a));
    }
    expect(getProgramsByField('نامعلوم')).toEqual([]);
  });

  it('normalizes Arabic letters, diacritics and spacing in queries and field filters', () => {
    const standard = searchCutoffPrograms('کابل طبی', 'طب');
    expect(standard.length).toBeGreaterThan(0);
    expect(searchCutoffPrograms('  كابل   طِبي  ', 'طب')).toEqual(standard);
    expect(searchCutoffPrograms('ننګرهار').length).toBeGreaterThan(0);
    expect(searchCutoffPrograms('', 'كمپيوتر ساينس')).toEqual(getProgramsByField('کمپیوتر ساینس'));
    expect(searchCutoffPrograms('', 'نامعلوم')).toEqual([]);
  });

  it('states the reference year, variation, scope and limits in Dari', () => {
    expect(CUTOFF_DISCLAIMER_DARI).toMatch(/۱۴۰۵/);
    expect(CUTOFF_DISCLAIMER_DARI).toMatch(/هر سال تغییر/);
    expect(CUTOFF_DISCLAIMER_DARI).toMatch(/قبولی عمومی/);
    expect(CUTOFF_DISCLAIMER_DARI).toMatch(/سهمیه‌های ولایتی را شامل نمی‌شود/);
    expect(CUTOFF_DISCLAIMER_DARI).toMatch(/قبولی را تضمین نمی‌کند/);
  });
});
