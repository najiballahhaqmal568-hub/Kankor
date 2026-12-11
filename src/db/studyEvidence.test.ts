import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from '../data/bank';
import { getCorrectIndex } from '../data/schema';
import { computeSurvivalBooklet } from '../logic/survivalBooklet';
import { exportProgressBackup, importProgressBackup } from './backup';
import { db } from './db';
import { getMistakeAnswer, recordStudyResponse, studyMistakeAnswer, toggleAnswerMistakeTag } from './mistakeAnswers';
import { enqueueManualReview } from './reviewQueue';
import { loadStudyEvidence } from './studyEvidence';

const question = ALL_QUESTIONS.find(({ verified }) => verified)!;
const correct = getCorrectIndex(question);
const wrong = (correct + 1) % question.options.length;

beforeEach(() => db.open());
afterEach(() => db.delete());

describe('long-term study evidence', () => {
  it('deduplicates a session response, keeps the record when a tag is removed, and backs up learning progress', async () => {
    await db.questions.put(question);
    const first = studyMistakeAnswer('practice-first', question, wrong, 'practice');
    const second = studyMistakeAnswer('review-second', question, wrong, 'review');
    await Promise.all([recordStudyResponse(first, 1), recordStudyResponse(first, 1)]);
    await recordStudyResponse(second, 2);
    await toggleAnswerMistakeTag(first, 'rushed', 3);
    await toggleAnswerMistakeTag(first, 'rushed', 4);
    expect(await getMistakeAnswer(first.attemptId, question.id)).toMatchObject({ answeredAt: 1, correct: false });
    expect(await db.answers.count()).toBe(2);
    expect(computeSurvivalBooklet(await loadStudyEvidence()).stubbornItems).toHaveLength(1);
    await recordStudyResponse(studyMistakeAnswer('practice-third', question, correct, 'practice'), 5);
    const backup = await exportProgressBackup();
    expect(backup.schemaVersion).toBe(3);
    await db.answers.clear();
    await importProgressBackup(JSON.stringify(backup));
    expect((await loadStudyEvidence()).answers.map(({ answeredAt, correct }) => [answeredAt, correct]))
      .toEqual([[1, false], [2, false], [5, true]]);
    await recordStudyResponse(studyMistakeAnswer('practice-fourth', question, correct, 'practice'), 6);
    expect(computeSurvivalBooklet(await loadStudyEvidence()).stubbornItems).toEqual([]);
  });

  it('refreshes only an existing due card after a correct repair answer', async () => {
    const now = 123456;
    await enqueueManualReview(question.id, question.subject, now - 1);
    await recordStudyResponse(studyMistakeAnswer('practice-repair', question, correct, 'practice'), now, true);
    const card = await db.srsCards.get(question.id);
    expect(card).toMatchObject({ repetitions: 1, lastQuality: 4 });
    expect(card?.dueDate).toBeGreaterThan(now);
    await recordStudyResponse(studyMistakeAnswer('practice-other', question, correct, 'practice'), now + 1, true);
    expect(await db.srsCards.get(question.id)).toEqual(card);
  });
});
