import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { getCurriculumNode } from '../data/curriculum';
import { getCorrectIndex, type Question } from '../data/schema';
import { computeMasteryMap } from '../logic/masteryMap';
import { SM2_DAY_MS } from '../logic/sm2';
import { computeSurvivalBooklet } from '../logic/survivalBooklet';
import { exportProgressBackup, importProgressBackup, validateBackupPayload } from './backup';
import { db } from './db';
import { getMistakeAnswer, recordStudyResponse, studyMistakeAnswer } from './mistakeAnswers';
import { schedulePracticeRecall } from './practiceRecall';
import { enqueueManualReview } from './reviewQueue';
import { loadStudyEvidence } from './studyEvidence';

const question: Question = { ...ALL_QUESTIONS.find(({ verified }) => verified)!, source_type: 'bank' };
const correct = getCorrectIndex(question);
const wrong = (correct + 1) % question.options.length;
const now = 100 * SM2_DAY_MS;

beforeEach(() => db.open());
afterEach(() => db.delete());

describe('Bank practice guesses', () => {
  it('records an explicit guess once, reviews correct guesses tomorrow, and restores them as uncertain evidence', async () => {
    await db.questions.put(question);
    const guess = studyMistakeAnswer('practice-guess', question, correct, 'practice', true);
    await Promise.all([recordStudyResponse(guess, now), recordStudyResponse(guess, now)]);
    await recordStudyResponse(studyMistakeAnswer('practice-independent', question, correct, 'practice'), now + 1);

    expect(await db.answers.count()).toBe(2);
    expect(await db.srsCards.get(question.id)).toMatchObject({ lastQuality: 2, intervalDays: 1, dueDate: now + SM2_DAY_MS });
    expect((await db.srsCards.get(question.id))?.lastMistakeAt).toBeUndefined();
    const backup = await exportProgressBackup();
    expect(backup.data.answers[0]).toMatchObject({ correct: true, guessed: true });
    expect(backup.data.answers[1]).not.toHaveProperty('guessed');
    expect(() => validateBackupPayload({ ...backup,
      data: { ...backup.data, answers: [{ ...backup.data.answers[0], guessed: false }] },
    })).toThrow();
    expect(() => validateBackupPayload({ ...backup,
      data: { ...backup.data, answers: [{ ...backup.data.answers[0], studyContext: 'review' }] },
    })).toThrow();
    await importProgressBackup(JSON.stringify(backup));

    const evidence = await loadStudyEvidence(now + 2);
    expect(evidence.answers[0]).toMatchObject({ correct: true, guessed: true });
    const node = getCurriculumNode(question.curriculum_node_id)!;
    const mastery = computeMasteryMap({ ...evidence, nodes: [node] });
    expect(mastery.entries[0]).toMatchObject({ status: 'fragile', accuracy: 1 });

    const misses = [now - 3, now - 2].map((answeredAt) =>
      ({ questionId: question.id, answeredAt, selectedIndex: wrong, correct: false }));
    const booklet = computeSurvivalBooklet({ ...evidence, answers: [...misses, ...evidence.answers] });
    expect(booklet.stubbornItems[0]).toMatchObject({ wrongCount: 2, correctCount: 2 });
  });

  it('pulls a later card forward while keeping an earlier card and its history', async () => {
    const early = { ...question, id: 'early-review' };
    await enqueueManualReview(early.id, early.subject, now - 1);
    const earlyCard = await db.srsCards.get(early.id);
    await enqueueManualReview(question.id, question.subject, now + 3 * SM2_DAY_MS);
    const lastMistakeAt = now - 12;
    await db.srsCards.update(question.id, { lastMistakeAt });
    await recordStudyResponse(studyMistakeAnswer('practice-guess', early, correct, 'practice', true), now);
    await recordStudyResponse(studyMistakeAnswer('practice-guess', question, correct, 'practice', true), now);

    expect(await db.srsCards.get(early.id)).toEqual(earlyCard);
    expect(await db.srsCards.get(question.id)).toMatchObject({ dueDate: now + SM2_DAY_MS, lastMistakeAt });
  });

  it('keeps wrong guesses as wrong and omits markers for reviews and original form questions', async () => {
    const form = { ...question, source_type: 'kankor_form' as const };
    expect(studyMistakeAnswer('form', form, correct, 'practice', true)).not.toHaveProperty('guessed');
    expect(studyMistakeAnswer('review', question, correct, 'review', true)).not.toHaveProperty('guessed');
    await recordStudyResponse(studyMistakeAnswer('practice-wrong', question, wrong, 'practice', true), now);
    expect(await getMistakeAnswer('practice-wrong', question.id)).toMatchObject({ correct: false, guessed: true });
    expect(await db.srsCards.count()).toBe(0);
  });

  it('rolls back the answer when its review could not be saved', async () => {
    const failCard = () => { throw new Error('Review write failed'); };
    db.srsCards.hook('creating', failCard);
    try {
      await expect(recordStudyResponse(studyMistakeAnswer('practice-guess', question, correct, 'practice', true), now))
        .rejects.toThrow('Review write failed');
    } finally {
      db.srsCards.hook('creating').unsubscribe(failCard);
    }
    expect(await db.answers.count()).toBe(0);
    expect(await db.srsCards.count()).toBe(0);
  });
});

describe('performance-based recall', () => {
  it('applies the selected delay and retains existing fresh questions and deadline when rescheduled', async () => {
    const fresh = [1, 2, 3].map((n) => ({ ...question, id: `adaptive-recall-${n}` }));
    await db.questions.bulkAdd([question, ...fresh]);
    const target = { sample: question, title: question.topic, sourceType: 'bank', excludeIds: new Set([question.id]) } as const;
    const scheduled = await schedulePracticeRecall({ ...target, evidence: { answered: 2, missed: 0, guessed: 1 } }, now);

    expect(scheduled?.dueAt).toBe(now + SM2_DAY_MS);
    expect(new Set(scheduled?.questionIds)).toEqual(new Set(fresh.map(({ id }) => id)));
    expect(await schedulePracticeRecall({ ...target, evidence: { answered: 2, missed: 0, guessed: 0 } }, now + 10))
      .toEqual(scheduled);
  });
});
