import { describe, expect, it } from 'vitest';
import { decodeTeacherExamPack, encodeTeacherExamPack, resolveTeacherExamPack, TEACHER_PACK_FORMAT,
  validateTeacherExamPack, type TeacherExamPack } from './teacherExamPack';

const pack: TeacherExamPack = { format: TEACHER_PACK_FORMAT, title: 'آزمون هفتم — د ښوونکي ازموینه',
  durationSec: 0, questionIds: ['q-2', 'q-0', 'q-1', 'q-3', 'q-4'], createdAt: 12345 };

describe('teacher exam packs', () => {
  it('imports UTF-8 transfer codes and plain JSON with the original order and no question text', () => {
    const code = encodeTeacherExamPack(pack);
    expect(code).toMatch(/^T5-[A-Za-z0-9_-]+$/);
    expect(decodeTeacherExamPack(code)).toEqual(pack);
    expect(decodeTeacherExamPack(JSON.stringify({ ...pack, questions: ['do not copy'] }))).toEqual(pack);
    expect(decodeTeacherExamPack('T5-!')).toBeUndefined();
  });

  it('rejects invalid titles, duration, count, duplicate IDs and invalid timestamps', () => {
    for (const bad of [{ title: ' ' }, { title: 'أ'.repeat(81) }, { durationSec: 59 }, { durationSec: 10801 },
      { questionIds: pack.questionIds.slice(0, 4) }, { questionIds: Array(41).fill('').map((_, i) => String(i)) },
      { questionIds: ['q-0', ...pack.questionIds.slice(1)] }, { createdAt: -1 }, { format: 'nonsense' }]) {
      expect(validateTeacherExamPack({ ...pack, ...bad })).toBeUndefined();
    }
    expect(validateTeacherExamPack({ ...pack, durationSec: 60 })).toBeDefined();
    expect(validateTeacherExamPack({ ...pack, durationSec: 10800 })).toBeDefined();
  });

  it('resolves verified ID matches in order and reports unavailable or unverified IDs', () => {
    const installed = ['q-0', 'q-1', 'q-2', 'q-3', 'q-8'].map((id) => ({ id, verified: id !== 'q-3' }));
    const result = resolveTeacherExamPack(pack, installed);
    expect(result.questions.map(({ id }) => id)).toEqual(['q-2', 'q-0', 'q-1']);
    expect(result.missingIds).toEqual(['q-3', 'q-4']);
  });
});
