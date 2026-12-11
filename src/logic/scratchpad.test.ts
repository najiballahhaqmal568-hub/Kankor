import { expect, it } from 'vitest';
import { fitScratchFrame, movedScratchPoint, normalizeScratchPoint, projectScratchPoint, scratchPointsAvailable,
  undoScratchStroke, type ScratchPage, type ScratchStroke } from './scratchpad';

it('clamps pointer samples and replays the original aspect ratio after rotation', () => {
  const portrait = fitScratchFrame(300, 450, 2 / 3);
  const point = normalizeScratchPoint(150, 225, portrait);
  expect(point).toEqual({ x: 0.5, y: 0.5 });
  expect(normalizeScratchPoint(-5, 600, portrait)).toEqual({ x: 0, y: 1 });
  const landscape = fitScratchFrame(600, 300, 2 / 3);
  expect(landscape).toEqual({ x: 200, y: 0, width: 200, height: 300 });
  expect(projectScratchPoint(point, landscape)).toEqual({ x: 300, y: 150 });
  expect(movedScratchPoint(point, point, landscape)).toBe(false);
  expect(movedScratchPoint(point, { x: 0.55, y: 0.5 }, landscape)).toBe(true);
});

it('undoes one stroke without changing another page and enforces a session-wide limit', () => {
  const stroke: ScratchStroke = { tool: 'pen', width: 0.01, points: [{ x: 0, y: 0 }] };
  const page: ScratchPage = { aspectRatio: 1, strokes: [stroke, { ...stroke, tool: 'eraser' }] };
  expect(undoScratchStroke(page)?.strokes).toEqual([stroke]);
  expect(page.strokes).toHaveLength(2);
  expect(undoScratchStroke({ ...page, strokes: [stroke] })).toBeUndefined();
  expect(scratchPointsAvailable(new Map([['a', page], ['b', page]]))).toBe(47_996);
  expect(scratchPointsAvailable(new Map([['a', { ...page, strokes: Array(2000).fill(stroke) }]]))).toBe(0);
});
