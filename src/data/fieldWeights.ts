import { CUTOFF_FIELDS } from './cutoffs';
import { ALL_CURRICULUM_NODES } from './curriculum';
import source from './field_weights.json';
import type { SubjectId } from './schema';

export interface FieldWeightProfile {
  field: string;
  titleDari: string;
  coreSubjects: readonly SubjectId[];
  weights: Readonly<Record<SubjectId, number>>;
}

export const FIELD_WEIGHT_LABEL = source.label;
export const ALL_FIELD_WEIGHT_PROFILES: readonly FieldWeightProfile[] = source.profiles;
export const MIN_SUBJECT_WEIGHT = 2;

const profilesByField = new Map(ALL_FIELD_WEIGHT_PROFILES.map((profile) => [profile.field, profile]));
const canonicalSubjects = new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject));

export function getFieldWeightProfile(field: string): FieldWeightProfile {
  return profilesByField.get(field.trim()) ?? profilesByField.get('default')!;
}

export function validateFieldWeights(
  profiles: readonly FieldWeightProfile[] = ALL_FIELD_WEIGHT_PROFILES,
): string[] {
  const expectedFields = new Set([...CUTOFF_FIELDS, 'default']);
  const seen = new Set<string>();
  const errors: string[] = [];

  for (const { field, titleDari, coreSubjects, weights } of profiles) {
    if (!expectedFields.has(field)) errors.push(`رشتهٔ ناشناخته: ${field}`);
    if (seen.has(field)) errors.push(`رشتهٔ تکراری: ${field}`);
    seen.add(field);
    if (!titleDari.trim()) errors.push(`عنوان رشته خالی است: ${field}`);

    const core = new Set(coreSubjects);
    if (core.size < 2 || core.size > 3 || core.size !== coreSubjects.length ||
        coreSubjects.some((subject) => !canonicalSubjects.has(subject))) {
      errors.push(`مضامین اصلی رشته معتبر نیست: ${field}`);
    }

    const entries = Object.entries(weights);
    if (entries.length !== canonicalSubjects.size ||
        entries.some(([subject, weight]) =>
          !canonicalSubjects.has(subject) || !Number.isInteger(weight) || weight < MIN_SUBJECT_WEIGHT,
        )) {
      errors.push(`وزن مضامین رشته معتبر نیست: ${field}`);
    }
    if (entries.reduce((total, [, weight]) => total + weight, 0) !== 100) {
      errors.push(`مجموع وزن‌ها برابر صد نیست: ${field}`);
    }
  }

  for (const field of expectedFields) {
    if (!seen.has(field)) errors.push(`پروفایل رشته موجود نیست: ${field}`);
  }
  return errors;
}
