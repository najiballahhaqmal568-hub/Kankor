import { CUTOFFS_1405 } from './cutoffs';
import source from './success_stories.json';

export interface SuccessStory {
  id: string;
  displayName: string;
  province?: string;
  year: number;
  score: number;
  admittedProgram: string;
  field: string;
  quoteDari: string;
  quotePashto?: string;
  photoAsset?: string;
  consentGiven: boolean;
  consentRecordedAt: string;
  removalRequested?: boolean;
}

const requiredText = ['id', 'displayName', 'admittedProgram', 'field', 'quoteDari'] as const;
const optionalText = ['province', 'quotePashto', 'photoAsset'] as const;
const allowedFields = new Set<string>([
  ...requiredText, ...optionalText, 'year', 'score', 'consentGiven', 'consentRecordedAt', 'removalRequested',
]);
const localPhotoPath = /^(?:\.\/)?(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_-][\p{L}\p{N}_.-]*\.(?:avif|gif|jpe?g|png|svg|webp)$/u;

export function containsContactInfo(text: string): boolean {
  const normalized = text.normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/[٠-٩۰-۹]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10));
  const phone = /[0-9](?:[\s().-]*[0-9]){7}/;
  const url = /(?:https?:\/\/|(?:t|wa)\.me\/|www\.)/iu;
  // The same marker covers email addresses and social handles in either script.
  const addressOrHandle = /@[\p{L}\p{N}_]/u;
  return phone.test(normalized) || url.test(normalized) || addressOrHandle.test(normalized);
}

function validConsentDate(value: unknown): boolean {
  if (typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value)) {
    return false;
  }
  const day = value.slice(0, 10);
  const dayStart = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(Date.parse(value)) && Number.isFinite(dayStart.getTime()) &&
    dayStart.toISOString().startsWith(day);
}

export function validateSuccessStory(story: unknown): string[] {
  if (typeof story !== 'object' || story === null ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(story))) {
    return ['Story must be an object.'];
  }

  const record = story as Record<string, unknown>;
  const errors: string[] = [];
  if (Object.keys(record).some((field) => !allowedFields.has(field))) {
    errors.push('Story contains unsupported fields.');
  }
  if (record.consentGiven !== true) errors.push('Explicit consent is required.');
  if (record.removalRequested !== undefined && record.removalRequested !== false) {
    errors.push('Removal was requested or the removal flag is invalid.');
  }
  if (!validConsentDate(record.consentRecordedAt)) errors.push('Consent requires a valid ISO date.');
  if (typeof record.year !== 'number' || !Number.isInteger(record.year) || record.year < 1 || record.year > 9999) {
    errors.push('Year must be an integer between 1 and 9999.');
  }
  if (typeof record.score !== 'number' || !Number.isFinite(record.score) || record.score < 0 || record.score > 360) {
    errors.push('Score must be between 0 and 360.');
  }

  for (const field of [...requiredText, ...optionalText]) {
    const value = record[field];
    if (value === undefined && optionalText.some((optional) => optional === field)) continue;
    if (typeof value !== 'string' || !value.trim()) {
      errors.push(`${field} must be non-empty text.`);
    } else if (containsContactInfo(value)) {
      errors.push(`${field} contains contact information.`);
    }
  }
  if (record.photoAsset !== undefined &&
    (typeof record.photoAsset !== 'string' || !localPhotoPath.test(record.photoAsset))) {
    errors.push('Photo must use a relative local image path.');
  }
  return errors;
}

export function getPublishableStories(stories: readonly unknown[] = source.stories): SuccessStory[] {
  return stories.filter((story): story is SuccessStory => validateSuccessStory(story).length === 0);
}

export const ENCOURAGEMENT_1405_STATS = {
  year: CUTOFFS_1405.year,
  source: CUTOFFS_1405.source,
  totalTakers: CUTOFFS_1405.stats.total_takers_general,
  passedPublicUni: CUTOFFS_1405.stats.passed_public_uni,
  passRatePct: CUTOFFS_1405.stats.pass_rate_pct,
  // Official 1405 general results by score band, documented in docs/internal/FEATURE_SPEC_planner_prediction.md §8.
  band150To180Count: 40_416,
  band150To180PassPct: 36.9,
  band320PlusPassPct: 85.5,
} as const;
