import { describe, expect, it } from 'vitest';
import {
  perfBand,
  studyRecommendations,
  topicBreakdown,
  weakestTopics,
} from './analytics';
import { getCurriculumNode } from '../data/curriculum';
import type { AnswerRecord, Question } from '../data/schema';

const equations = getCurriculumNode('math-10-quadratic-equations')!;
const geometry = getCurriculumNode('math-11-analytic-geometry')!;
const motion = getCurriculumNode('phys-11-kinematics')!;
const questions: Record<string, Question> = {
  m1: mk('m1', equations, 'کتاب الجبر'),
  m2: mk('m2', equations, 'کتاب الجبر'),
  m3: mk('m3', geometry, 'کتاب هندسه'),
  p1: mk('p1', motion, 'کتاب فزیک'),
};

function mk(id: string, node: typeof equations, chapterRef: string): Question {
  return {
    id,
    subject: node.subject,
    topic: node.title,
    curriculum_node_id: node.id,
    difficulty: 'آسان',
    question: '',
    options: [
      { text: 'a', correct: true, why_correct: '' },
      { text: 'b', correct: false, why_wrong: '' },
    ],
    explanation: '',
    chapter_ref: chapterRef,
    language: 'dari',
    source: 'test',
    verified: true,
  };
}

const lookup = (id: string) => questions[id];

function ans(questionId: string, correct: boolean): AnswerRecord {
  const q = questions[questionId];
  return {
    attemptId: 'a',
    questionId,
    subject: q.subject,
    selectedIndex: correct ? 0 : 1,
    correct,
    timeSpentSec: 0,
  };
}

describe('perfBand', () => {
  it('بازه‌ها را درست تشخیص می‌دهد', () => {
    expect(perfBand(0.9)).toBe('good');
    expect(perfBand(0.6)).toBe('mid');
    expect(perfBand(0.3)).toBe('weak');
  });
});

describe('topicBreakdown', () => {
  it('بر اساس مبحث تجمیع و نسبت را حساب می‌کند', () => {
    const answers = [ans('m1', true), ans('m2', false), ans('m3', true), ans('p1', false)];
    const topics = topicBreakdown(answers, lookup);
    const algebra = topics.find((t) => t.topic === equations.title)!;
    expect(algebra).toMatchObject({ total: 2, correct: 1, grade: equations.grade });
    expect(algebra.ratio).toBeCloseTo(0.5);
  });
});

describe('weakestTopics', () => {
  it('فقط مباحث دارای غلط را، از ضعیف به قوی، برمی‌گرداند', () => {
    const answers = [ans('m1', true), ans('m2', false), ans('m3', true), ans('p1', false)];
    const weak = weakestTopics(topicBreakdown(answers, lookup));
    // هندسه کامل درست است پس نباید بیاید
    expect(weak.map((t) => t.topic)).not.toContain(geometry.title);
    // حرکت (۰٪) باید قبل از الجبر (۵۰٪) باشد
    expect(weak[0].topic).toBe(motion.title);
  });
});

describe('studyRecommendations', () => {
  it('پیشنهادها را بر اساس مضمون گروه‌بندی و chapter_ref تکراری را حذف می‌کند', () => {
    const answers = [ans('m1', false), ans('m2', false), ans('p1', false)];
    const groups = studyRecommendations(answers, lookup);
    const math = groups.find((g) => g.subject === 'ریاضیات')!;
    // m1 و m2 هر دو chapter_ref یکسان دارند → فقط یک مورد
    expect(math.items).toHaveLength(1);
    expect(groups.find((g) => g.subject === 'فزیک')!.items).toHaveLength(1);
  });

  it('برای پاسخ درست پیشنهادی نمی‌دهد', () => {
    expect(studyRecommendations([ans('m1', true)], lookup)).toHaveLength(0);
  });
});
