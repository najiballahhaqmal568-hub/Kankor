import { describe, expect, it } from 'vitest';
import { CUTOFF_FIELDS } from './cutoffs';
import { ALL_CURRICULUM_NODES } from './curriculum';
import {
  ALL_FIELD_WEIGHT_PROFILES, getFieldWeightProfile, MIN_SUBJECT_WEIGHT, validateFieldWeights,
} from './fieldWeights';
import source from './field_weights.json';

describe('study strategy profiles', () => {
  it('has a valid profile for each of the 13 fields and the default', () => {
    expect(source.schema_version).toBe('1.0.0');
    expect(source.label).toBe('استراتژی مطالعه (نه ضریب رسمی)');
    expect(ALL_FIELD_WEIGHT_PROFILES).toHaveLength(14);
    expect(validateFieldWeights()).toEqual([]);
    const subjects = [...new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject))].sort();
    for (const field of [...CUTOFF_FIELDS, 'default']) {
      const profile = getFieldWeightProfile(field);
      expect(profile.field).toBe(field);
      expect(Object.keys(profile.weights).sort()).toEqual(subjects);
      expect(profile.weights['علوم دینی']).toBeGreaterThanOrEqual(MIN_SUBJECT_WEIGHT);
      expect(Object.values(profile.weights).reduce((sum, weight) => sum + weight, 0)).toBe(100);
      expect(profile.coreSubjects.length).toBeGreaterThanOrEqual(2);
      expect(profile.coreSubjects.every((subject) => subjects.includes(subject))).toBe(true);
      const science = ['ریاضیات', 'فزیک', 'کیمیا', 'بیولوژی'];
      expect(science.reduce((sum, subject) => sum + profile.weights[subject], 0)).toBeGreaterThanOrEqual(50);
    }
  });

  it('falls back to the default profile and preserves the core priorities of medicine and engineering', () => {
    expect(getFieldWeightProfile('نامعلوم')).toBe(getFieldWeightProfile('default'));
    expect(getFieldWeightProfile(' طب ').coreSubjects).toEqual(['بیولوژی', 'کیمیا']);
    expect(getFieldWeightProfile('انجنیری').coreSubjects).toContain('ریاضیات');
  });

  it('reports an invalid or incomplete configuration', () => {
    const profile = getFieldWeightProfile('طب');
    expect(validateFieldWeights([{ ...profile, coreSubjects: ['ریاضیات', 'ریاضیات'], weights: {} }]))
      .toEqual(expect.arrayContaining([
        expect.stringContaining('مضامین اصلی'),
        expect.stringContaining('وزن مضامین'),
        expect.stringContaining('مجموع وزن‌ها'),
        expect.stringContaining('پروفایل رشته موجود نیست'),
      ]));
  });
});
