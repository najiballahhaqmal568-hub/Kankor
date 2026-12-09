import { describe, expect, it } from 'vitest';
import { getCurriculumNode } from '../data/curriculum';
import { readBankFilters } from './bankFilters';

describe('bank deep-link filters', () => {
  const subject = 'فزیک';
  const topic = getCurriculumNode('phys-11-kinematics')!.title;

  it('restores the exact decoded subject and chapter title', () => {
    const encoded = new URLSearchParams({ subject, topic }).toString();
    expect(readBankFilters(new URLSearchParams(encoded))).toEqual({ subject, topic });
  });

  it('retains a valid chapter even when the subject has questions only in other chapters', () => {
    const emptyTopic = getCurriculumNode('phys-10-heat')!.title;
    expect(readBankFilters(new URLSearchParams({ subject, topic: emptyTopic })))
      .toEqual({ subject, topic: emptyTopic });
  });

  it('retains the chapter for a curriculum subject with no questions yet', () => {
    const node = getCurriculumNode('dari-10-grammar')!;
    const params = new URLSearchParams({ subject: node.subject, topic: node.title });
    expect(readBankFilters(params)).toEqual({ subject: node.subject, topic: node.title });
  });

  it('keeps the subject and ignores a chapter from a different subject', () => {
    const otherSubjectTopic = getCurriculumNode('math-10-logic')!.title;
    expect(readBankFilters(new URLSearchParams({ subject, topic: otherSubjectTopic })))
      .toEqual({ subject, topic: 'all' });
  });

  it('opens the normal unfiltered bank without a supported subject', () => {
    const fallback = { subject: 'all', topic: 'all' };
    expect(readBankFilters(new URLSearchParams())).toEqual(fallback);
    expect(readBankFilters(new URLSearchParams({ subject: 'نامعلوم', topic }))).toEqual(fallback);
  });

  it('keeps the selected grade and ignores topics from other grades of the same subject', () => {
    const otherGradeTopic = getCurriculumNode('phys-10-heat')!.title;
    expect(readBankFilters(new URLSearchParams({ grade: '11', subject, topic: otherGradeTopic })))
      .toEqual({ grade: 11, subject, topic: 'all' });
    expect(readBankFilters(new URLSearchParams({ grade: '11', subject, topic })))
      .toEqual({ grade: 11, subject, topic });
    expect(readBankFilters(new URLSearchParams({ grade: '9', subject, topic })))
      .toEqual({ subject, topic });
  });
});
