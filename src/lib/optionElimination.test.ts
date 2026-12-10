import { expect, it } from 'vitest';
import { clearExamOptionElimination, createOptionElimination, examOptionElimination } from './optionElimination';

it('toggles choices independently per question and restores a marked choice on selection', () => {
  const options = createOptionElimination();
  expect(options.toggle('one', 0)).toBe('marked');
  expect(options.toggle('one', 2)).toBe('marked');
  expect(options.get('other')).toEqual([]);
  expect(options.restore('one', 0)).toBe(true);
  expect(options.get('one')).toEqual([2]);
  expect(options.toggle('one', 2)).toBe('restored');
  expect(options.get('one')).toEqual([]);
});

it('does not change elimination once an answer is locked', () => {
  const options = createOptionElimination();
  options.toggle('one', 2);
  expect(options.toggle('one', 2, true)).toBeUndefined();
  expect(options.toggle('one', 3, true)).toBeUndefined();
  expect(options.get('one')).toEqual([2]);
});

it('retains the active attempt and releases all marks when it ends', () => {
  const options = examOptionElimination('attempt');
  options.toggle('one', 3);
  clearExamOptionElimination('other');
  expect(examOptionElimination('attempt').get('one')).toEqual([3]);
  clearExamOptionElimination('attempt');
  expect(options.get('one')).toEqual([]);
  expect(examOptionElimination('attempt').get('one')).toEqual([]);
  clearExamOptionElimination();
});
