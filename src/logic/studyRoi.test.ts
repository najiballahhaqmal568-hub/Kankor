import { describe, expect, it } from 'vitest';
import type { MistakeTag } from '../data/schema';
import { computeStudyRoi } from './studyRoi';

function answer(subject: string, topic: string, isCorrect: boolean, mistakeTag?: MistakeTag, timeSpentMs?: number) {
  return { questionId: `${subject}-${topic}`, subject, topic, isCorrect, mistakeTag, timeSpentMs };
}

describe('weekly study ROI', () => {
  it('requires three answers and derives missing subjects and topics from the real lookup', () => {
    const entered = answer('subject-a', 'short-sample', false);
    const questionsById = new Map([['known', {subject: 'subject-b', topic: 'canonical-topic'}]]);
    const known = { questionId: 'known', isCorrect: false };
    const result = computeStudyRoi({ answers: [entered, entered, known, known, known, {questionId: 'unknown', isCorrect: false}], questionsById });
    expect(result).toMatchObject({
      hasEnoughData: true, usedFieldStrategy: false,
      lowSampleTopics: [{ subject: 'subject-a', topic: 'short-sample', attempts: 2 }],
      topPriorities: [{ subject: 'subject-b', topic: 'canonical-topic', attempts: 3, priorityScore: 1 }],
    });
    expect(computeStudyRoi({ answers: [entered] }).hasEnoughData).toBe(false);
  });

  it('combines near-mastery and correctable-majority boosts with weights', () => {
    const answers = [answer('custom','same', true), answer('custom','same', true),
      answer('custom','same', false, 'rushed'), answer('custom','same', false, 'forgot')];
    const raw = computeStudyRoi({ answers });
    const weighted = computeStudyRoi({ answers, fieldStrategy: { field: 'target-fixture', weights: { custom: 4 } } });
    expect(raw.topPriorities[0]).toMatchObject({ priorityScore: 0.75, accuracy: 0.5,
      dominantMistakeTag: 'rushed', reasonKey: 'quickMistakes', missionType: 'quick_win' });
    expect(weighted).toMatchObject({ usedFieldStrategy: true, targetFieldName: 'target-fixture',
      topPriorities: [{ priorityScore: 3 }] });
  });

  it('separates deep concept gaps and slow errors from quick practice based on valid data', () => {
    const answers = [
      answer('test','slow',true), answer('test','slow',false,'calculation',90_000), answer('test','slow',false,'rushed',0),
      answer('test','concepts',true), answer('test','concepts',false,'concept'), answer('test','concepts',false,'concept'),
      answer('test','quick',true), answer('test','quick',false,'forgot',60_000), answer('test','quick',false,'concept',60_000),
    ];
    const result = computeStudyRoi({ answers });
    expect(result.deepStudyCount).toBe(2);
    expect(result.quickWinCount).toBe(1);
    expect(result.topPriorities).toEqual(expect.arrayContaining([
      expect.objectContaining({ topic: 'slow', avgWrongSec: 90, missionType: 'deep_study', reasonKey: 'slowWrong' }),
      expect.objectContaining({ topic: 'concepts', missionType: 'deep_study', reasonKey: 'conceptGap' }),
      expect.objectContaining({ topic: 'quick', avgWrongSec: 60, missionType: 'quick_win', reasonKey: 'accuracyGap' }),
    ]));
  });

  it('separates subjects with the same topic and removes maintenance topics at the boundary', () => {
    const answers = [
      ...Array.from({ length: 20 }, (_, i) => answer('strong','shared',i < 17)),
      ...Array.from({ length: 6 }, (_, index) => Array(3).fill(answer(`subject-${index}`,'shared',false))).flat(),
    ];
    const result = computeStudyRoi({ answers });
    expect(result.maintenanceTopics).toMatchObject([{ subject: 'strong', accuracy: 0.85 }]);
    expect(result.topPriorities).toHaveLength(5);
    expect(result.topPriorities.map(({ subject }) => subject)).toEqual(['subject-0', 'subject-1', 'subject-2', 'subject-3', 'subject-4']);
    expect(result.quickWinCount).toBe(6);
    expect(computeStudyRoi({ answers: answers.slice(0, 20) })).toMatchObject({ hasEnoughData: true, topPriorities: [] });
  });
});
