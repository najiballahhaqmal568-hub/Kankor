import { describe, expect, it } from 'vitest';
import { pickNextBestAction, STARTER_PRACTICE_COUNT, type DailyCoachSnapshot } from './dailyCoach';

const input: DailyCoachSnapshot = {
  dueReviewCount: 0, rustingNodesCount: 0, hasPracticeQuestions: true,
};
const todayTask = { id: 'lesson / next', title: 'درس بعدی' };
const quickWin = { subject: 'مضمون تازه', topic: 'مبحث + نکته' };
const withPlan = { ...input, todayTask };
const withRoi = { ...withPlan, quickWin };
const withRust = { ...withRoi, rustingNodesCount: 2 };
const withDue = { ...withRust, dueReviewCount: 5 };

const withPractice = { ...withDue, activePractice: { answered: 3, total: 10 } };

describe('the single daily coach action', () => {
  it('resumes an unfinished exam before all other work', () => {
    expect(pickNextBestAction({ ...withPractice, activeExam: { answered: 0, total: 16 } }))
      .toMatchObject({ kind: 'resume_exam', to: '/exam/run', params: { count: 0, total: 16 } });
  });

  it('resumes saved practice before due review', () => {
    expect(pickNextBestAction(withPractice)).toMatchObject({
      kind: 'resume_practice', to: '/bank?resume=1', params: { count: 3, total: 10 },
    });
  });

  it('opens due review before repair, ROI and the plan', () => {
    expect(pickNextBestAction(withDue)).toMatchObject({ kind: 'due_review', to: '/review', params: { count: 5 } });
  });

  it('starts repair across rusting nodes', () => {
    expect(pickNextBestAction(withRust))
      .toMatchObject({ kind: 'repair_rust', to: '/mastery-map?repair=1', params: { minutes: 3, count: 2 } });
  });

  it('opens an exact subject and topic without mangling URL syntax', () => {
    const action = pickNextBestAction(withRoi);
    expect(action.kind).toBe('quick_win_roi');
    expect(Object.fromEntries(new URL(action.to, 'https://example.test').searchParams))
      .toEqual({ ...quickWin, practice: '1' });
  });

  it('links straight to the pending plan task when higher priorities are absent', () => {
    expect(pickNextBestAction(withPlan)).toMatchObject({ kind: 'today_plan', to: '/plan?task=lesson+%2F+next' });
  });

  it('starts the requested practice size or offers the calculation club on an empty bank', () => {
    expect(pickNextBestAction(input))
      .toMatchObject({ kind: 'starter_practice', to: `/bank?practice=1&count=${STARTER_PRACTICE_COUNT}` });
    expect(pickNextBestAction({ ...input, hasPracticeQuestions: false }))
      .toMatchObject({ kind: 'starter_practice', to: '/calc-club' });
  });
});
