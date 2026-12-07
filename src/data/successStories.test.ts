import { describe, expect, it } from 'vitest';
import { CUTOFFS_1405 } from './cutoffs';
import { containsContactInfo, ENCOURAGEMENT_1405_STATS, getPublishableStories, validateSuccessStory } from './successStories';
import type { SuccessStory } from './successStories';
import source from './success_stories.json';

const consented: SuccessStory = {
  id: 'consent-fixture',
  displayName: 'شاگرد',
  province: 'غور',
  year: 1405,
  score: 285.5,
  admittedProgram: 'پوهنتون هرات',
  field: 'ادبیات',
  quoteDari: 'تمرین پیوسته به من کمک کرد.',
  quotePashto: 'پرله‌پسې تمرین راسره مرسته وکړه.',
  photoAsset: './stories/portrait.webp',
  consentGiven: true,
  consentRecordedAt: '2024-02-29T10:30:00+04:30',
};

describe('Our Stars catalog', () => {
  it('has a versioned policy and publishes only valid catalog entries', () => {
    expect(source.schema_version).toBe('1.0.0');
    expect(source.policy).toMatch(/explicit consent.*remove.*contact information/i);
    expect(source.stories.flatMap(validateSuccessStory)).toEqual([]);
    expect(getPublishableStories()).toHaveLength(source.stories.length);
  });

  it('uses the cutoff dataset for official 1405 aggregates and includes the documented bands', () => {
    expect(ENCOURAGEMENT_1405_STATS).toEqual({
      year: 1405,
      source: CUTOFFS_1405.source,
      totalTakers: CUTOFFS_1405.stats.total_takers_general,
      passedPublicUni: CUTOFFS_1405.stats.passed_public_uni,
      passRatePct: CUTOFFS_1405.stats.pass_rate_pct,
      band150To180Count: 40_416,
      band150To180PassPct: 36.9,
      band320PlusPassPct: 85.5,
    });
  });

  it('accepts consented stories with or without optional local media', () => {
    expect(validateSuccessStory(consented)).toEqual([]);
    expect(validateSuccessStory({ ...consented, photoAsset: undefined, consentRecordedAt: '2024-02-29' })).toEqual([]);
  });

  it.each([
    { consentGiven: false },
    { consentGiven: 'true' },
    { removalRequested: true },
    { removalRequested: 'false' },
    { consentRecordedAt: undefined },
    { consentRecordedAt: '2025-02-29' },
    { consentRecordedAt: '2024-02-29T25:30:00Z' },
    { consentRecordedAt: '29/02/2024' },
    { displayName: '   ' },
    { quotePashto: '' },
    { field: '' },
    { year: '1405' },
    { score: -1 },
    { score: 360.01 },
    { score: NaN },
    { extraContact: '@example' },
    { photoAsset: 'https://example.invalid/portrait.png' },
    { photoAsset: '//example.invalid/portrait.png' },
    { photoAsset: '../portrait.png' },
    { photoAsset: 'stories/%2e%2e/portrait.png' },
    { photoAsset: 'stories/photo.png?url=other' },
    { photoAsset: 'data:image/png;base64,payload' },
  ])('rejects invalid story details %#', (patch) => {
    expect(validateSuccessStory({ ...consented, ...patch })).not.toHaveLength(0);
  });

  it('filters rejected and malformed records and keeps inclusive score bounds', () => {
    const minimum = { ...consented, id: 'minimum', score: 0 };
    const maximum = { ...consented, id: 'maximum', score: 360 };
    expect(getPublishableStories([
      minimum, null, [], { ...consented, consentGiven: false },
      { ...consented, removalRequested: true }, { ...consented, quoteDari: 'learner@example.invalid' }, maximum,
    ])).toEqual([minimum, maximum]);
  });
});

describe('contact information detection', () => {
  it.each([
    { displayName: '0700 000 000' },
    { province: '۰۷۰۰-۰۰۰-۰۰۰' },
    { admittedProgram: '+۹۳ (۷۰) ۰۰۰ ۰۰۰۰' },
    { quoteDari: 'پیام: learner@example.invalid' },
    { quotePashto: 'له @example سره' },
    { quotePashto: 't.me/example' },
    { quoteDari: 'wa.me/example' },
    { quoteDari: 'https://example.invalid' },
    { displayName: '𝟢𝟩𝟢𝟢\u200B𝟢𝟢𝟢𝟢𝟢𝟢' },
    { field: '۱۲۳۴۵۶۷۸' },
    { id: '@example' },
  ])('rejects contact information in text field %#', (patch) => {
    expect(validateSuccessStory({ ...consented, ...patch }).join(' ')).toMatch(/contact information/);
  });

  it('recognizes Arabic digits and allows ordinary score and year references', () => {
    expect(containsContactInfo('٠٧٠ ٠٠٠ ٠٠٠٠')).toBe(true);
    expect(containsContactInfo('نمرهٔ ۳۵۰ در سال ۱۴۰۵')).toBe(false);
  });
});
