import { describe, expect, it } from 'vitest';
import type { ActiveExam, AnswerRecord, Attempt } from '../data/schema';
import { analyzeExamPace, classifyPace, createQuestionTimer } from './examTiming';

const active: ActiveExam = {
  attemptId: 'test',
  mode: 'diagnostic',
  blueprint: { mode: 'diagnostic', counts: { فزیک: 1, ریاضیات: 1 }, durationSec: 135 },
  questionIds: ['a', 'b'],
  startedAt: 0,
  deadline: 135_000,
  answers: {},
  flagged: [],
  currentIndex: 0,
};

describe('visible question timing', () => {
  it('adds multiple visits, excludes paused gaps and caps time at the exam deadline', () => {
    const clock = createQuestionTimer();
    clock.start('a', 1000);
    let next = clock.pause(active, 2500);
    clock.start('b', 2800);
    next = clock.pause(next, 4200);
    expect(clock.pause(next, 19_000)).toBe(next);
    clock.start('a', 19_000);
    next = clock.pause(next, 21_376);
    clock.start('b', 134_750);
    next = clock.pause(next, 140_000);
    expect(next.questionTimesMs).toEqual({ a: 3876, b: 1650 });
    expect(active.questionTimesMs).toBeUndefined();
  });

  it('adds to older second-based active timings when the exam resumes', () => {
    const clock = createQuestionTimer();
    clock.start('a', 1000);
    expect(clock.pause({ ...active, questionTimes: { a: 1.75, b: 2 } }, 1125).questionTimesMs).toEqual({ a: 1875 });
  });

  it('checkpoints long visible visits and discards a sleep or stalled-event gap', () => {
    const clock = createQuestionTimer();
    clock.start('a', 1000);
    let next = clock.checkpoint({ ...active, timeSpentMsByQuestion: { a: 350 } }, 11_000);
    expect(next.questionTimesMs).toEqual({ a: 10_350 });
    expect(clock.checkpoint(next, 72_000)).toBe(next);
    next = clock.checkpoint(next, 82_000);
    expect(clock.pause(next, 83_200).questionTimesMs).toEqual({ a: 21_550 });
  });

  it.each([
    [67.6, 67.5, 0.59, 'sink'],
    [26.9, 67.5, 0.59, 'rushed'],
    [27, 67.5, 0.59, 'balanced'],
    [67.5, 67.5, 0.59, 'balanced'],
    [75, 67.5, 0.6, 'balanced'],
    [15, 67.5, 0.95, 'balanced'],
  ])('classifies pace %s / target %s with accuracy %s as %s', (average, target, correct, expected) => {
    expect(classifyPace(average, target, correct)).toBe(expected);
  });

  it('uses the budget per question and mixes precise and legacy timing without treating missing time as zero', () => {
    const attempt: Attempt = {
      ...active, id: 'test', finishedAt: 120_000, durationSec: 120, score: 1, total: 3, questionIds: ['a', 'b', 'c'],
      blueprint: { ...active.blueprint, durationSec: 180 },
      perSubject: [{ subject: 'فزیک', total: 3, correct: 1, wrong: 1, unanswered: 1 }],
    };
    const base: AnswerRecord = { attemptId: 'test', questionId: 'a', subject: 'فزیک',
      selectedIndex: 0, correct: true, timeSpentSec: 70, timeSpentMs: 70_400 };
    const pace = analyzeExamPace(attempt, [base,
      { ...base, questionId: 'b', timeSpentMs: undefined, timeSpentSec: 10, correct: false },
      { ...base, questionId: 'c', timeSpentMs: undefined, timeSpentSec: 0, selectedIndex: null },
    ]);
    expect(pace).toMatchObject({
      targetSec: 60, averageSec: 40.2, timedCount: 2,
      subjects: [{ subject: 'فزیک', accuracy: 1 / 3, badge: 'balanced', averageSec: 40.2 }],
      slowest: [{ id: 'a', position: 1, seconds: 70.4 }, { id: 'b', position: 2, seconds: 10 }],
    });
    expect(analyzeExamPace(attempt, [{ ...base, timeSpentMs: undefined, timeSpentSec: 0 }])).toBeUndefined();
  });
});
