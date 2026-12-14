import { expect, it } from 'vitest';
import { buildLensPack, buildNewtonPack } from './physics-packs.mjs';
import { digest, read, sha } from './evidence.mjs';
import { guardPublication } from './gate.mjs';
import { checkMechanics } from './mechanics.mjs';
import { validateWorkedSolution } from '../../src/data/workedSolution.mjs';
import { readPublishedQuestions } from '../merge-batch.mjs';

it.each([['lenses',buildLensPack,10],['Newton',buildNewtonPack,15]])(
  'ships the checked %s solutions under the existing portable ID', (_, build, count) => {
    const {pack, questions} = build();
    const meta = read('public/packs/manifest.json').packs.find(p=>p.id===pack.id);
    expect(meta).toMatchObject({version:pack.version, questionCount:count, verifiedCount:count});
    const published = read('public/' + meta.url);
    expect(published).toEqual(questions);
    const bytes = Buffer.from(JSON.stringify(published)+'\n');
    expect(meta.sizeBytes).toBe(bytes.length);
    expect(meta.sha256).toBe(sha(bytes));
    expect(questions).toHaveLength(count);
    const ids = readPublishedQuestions().map(q => q.id);
    for (const q of questions) {
      expect(ids.filter(id=>id===q.id)).toHaveLength(1);
      expect(validateWorkedSolution(q.worked_solution,q.options)).toEqual([]);
      expect(q.worked_solution.narration).toBeTruthy();
      expect(q.worked_solution.trap).toBeTruthy();
      expect(q).not.toHaveProperty('audit');
    }
  });

it('recalculates all mechanics keys and holds edits to the published steps or voice script', () => {
  const {questions} = buildNewtonPack();
  for (const q of questions) expect(checkMechanics(q).status).toBe('pass');
  const original = digest(questions);
  const q = questions.find(q=>q.id.endsWith('-13'));
  expect(q.worked_solution.steps[1].math).toContain('−2 m/s²');
  expect(q.worked_solution.answer).toBe('۴۴۰ نیوتن');
  q.worked_solution.steps[1].math = 'a = 6 ÷ 3 = 2 m/s²';
  expect(()=>guardPublication([q])).toThrow();
  const {questions:clean} = buildNewtonPack();
  expect(digest(clean)).toBe(original);
  clean[0].worked_solution.narration = 'جواب دیگر';
  expect(()=>guardPublication(clean)).toThrow();
});
