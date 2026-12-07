import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS } from './bank';
import curriculum from './curriculum.json';
import {
  ALL_CURRICULUM_NODES,
  CURRICULUM_SCHEMA_VERSION,
  getCurriculumByGrade,
  getCurriculumBySubject,
  getCurriculumNode,
  getCurriculumTree,
  resolveCurriculumNodeId,
  validateCurriculum,
} from './curriculum';
import type { CurriculumFile, CurriculumKind, CurriculumNode, GradeLevel } from './schema';

const subjects = [
  'ریاضیات', 'فزیک', 'کیمیا', 'بیولوژی', 'دری', 'پشتو', 'انگلیسی', 'علوم دینی', 'تاریخ', 'جغرافیه',
];
const grades: GradeLevel[] = [10, 11, 12];
const math = 'ریاضیات';
const derivativesId = 'math-12-derivatives';

describe('curriculum data', () => {
  it('has a valid schema and all ten subjects in each grade', () => {
    expect(CURRICULUM_SCHEMA_VERSION).toBe('1.0.0');
    expect(curriculum.textbook_edition).toBe('نصاب رسمی معارف افغانستان (صنوف ۱۰، ۱۱ و ۱۲)');
    expect(validateCurriculum(curriculum as CurriculumFile)).toEqual([]);

    const tree = getCurriculumTree();
    expect(Object.keys(tree).sort()).toEqual([...subjects].sort());
    for (const subject of subjects) {
      for (const grade of grades) {
        expect(tree[subject][grade].length, `${subject} ${grade}`).toBeGreaterThan(0);
        expect(tree[subject][grade]).toEqual(getCurriculumByGrade(subject, grade));
      }
    }
    const ids = ALL_CURRICULUM_NODES.map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const node of ALL_CURRICULUM_NODES) {
      expect(node.id).toMatch(new RegExp(`^[a-z]+-${node.grade}-[a-z0-9]+(?:-[a-z0-9]+)*$`));
      expect(['practice', 'memorization']).toContain(node.kind);
      expect(node.estMinutes).toBeGreaterThanOrEqual(60);
      expect(node.estMinutes).toBeLessThanOrEqual(240);
    }
  });

  it('resolves every current question topic within its subject', () => {
    const unmapped = ALL_QUESTIONS
      .filter(({ subject, topic }) => !resolveCurriculumNodeId(subject, topic))
      .map(({ id, subject, topic }) => ({ id, subject, topic }));
    expect(unmapped).toEqual([]);
  });

  it('reports malformed records and repeated identifiers and positions', () => {
    const node: CurriculumNode = {
      id: derivativesId,
      subject: math,
      grade: 12,
      order: 2,
      title: 'مشتق و کاربردهای آن',
      kind: 'practice',
      estMinutes: 180,
    };
    const errors = validateCurriculum({
      schema_version: '1.0.0',
      textbook_edition: curriculum.textbook_edition,
      nodes: [
        node,
        { ...node },
        {
          ...node,
          id: 'bad-id',
          grade: 9 as GradeLevel,
          order: 0,
          title: ' ',
          kind: 'other' as CurriculumKind,
          estMinutes: -1,
        },
      ],
    });
    expect(errors).toHaveLength(8);
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringContaining('شناسهٔ تکراری'),
      expect.stringContaining('ترتیب 2'),
      expect.stringContaining('قالب شناسه'),
      expect.stringContaining('صنف معتبر نیست'),
      expect.stringContaining('ترتیب باید'),
      expect.stringContaining('عنوان خالی است'),
      expect.stringContaining('نوع فصل معتبر نیست'),
      expect.stringContaining('زمان تخمینی'),
    ]));
  });
});

describe('curriculum lookups', () => {
  it('lists chapters by grade and then order without exposing the indexed array', () => {
    const nodes = getCurriculumBySubject(math);
    const expected = ALL_CURRICULUM_NODES.filter((node) => node.subject === math)
      .sort((a, b) => a.grade - b.grade || a.order - b.order);
    expect(nodes).toEqual(expected);
    nodes.reverse();
    expect(getCurriculumBySubject(math)).toEqual(expected);
    expect(getCurriculumBySubject('ناشناخته')).toEqual([]);
  });

  it('lists only the requested subject and grade, in order', () => {
    const nodes = getCurriculumByGrade(math, 12);
    expect(nodes).toEqual(getCurriculumBySubject(math).filter((node) => node.grade === 12));
    expect(nodes.map((node) => node.order)).toEqual([1, 2, 3, 4]);
    expect(getCurriculumByGrade('ناشناخته', 10)).toEqual([]);
  });

  it('resolves an ID, an exact title and a normalized alias', () => {
    expect(getCurriculumNode(derivativesId)?.subject).toBe(math);
    expect(resolveCurriculumNodeId(math, derivativesId)).toBe(derivativesId);
    expect(resolveCurriculumNodeId(math, 'مشتق و کاربردهای آن')).toBe(derivativesId);
    expect(resolveCurriculumNodeId(math, '  كاربُرد   مشتق  ')).toBe(derivativesId);
  });

  it('does not resolve unknown or cross-subject topics and IDs', () => {
    expect(getCurriculumNode('unknown')).toBeUndefined();
    expect(resolveCurriculumNodeId(math, 'نامعلوم')).toBeUndefined();
    expect(resolveCurriculumNodeId(math, '   ')).toBeUndefined();
    expect(resolveCurriculumNodeId('فزیک', 'مشتق')).toBeUndefined();
    expect(resolveCurriculumNodeId('فزیک', derivativesId)).toBeUndefined();
  });
});
