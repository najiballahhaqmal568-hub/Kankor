export interface ScratchPoint { x: number; y: number }

export interface ScratchStroke {
  tool: 'pen' | 'accent' | 'eraser';
  /** Width relative to the original drawing area. */
  width: number;
  points: ScratchPoint[];
}

export interface ScratchPage {
  aspectRatio: number;
  strokes: ScratchStroke[];
}

export type ScratchPages = Map<string, ScratchPage>;

export interface ScratchFrame { x: number; y: number; width: number; height: number }

const POINT_LIMIT = 48_000;
const STROKE_LIMIT = 2_000;

/** Fit the original page proportionally, so rotation does not stretch shapes or lettering. */
export function fitScratchFrame(width: number, height: number, aspectRatio: number): ScratchFrame {
  const fittedWidth = Math.min(width, height * aspectRatio);
  const fittedHeight = fittedWidth / aspectRatio;
  return { x: (width - fittedWidth) / 2, y: (height - fittedHeight) / 2, width: fittedWidth, height: fittedHeight };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function normalizeScratchPoint(x: number, y: number, frame: ScratchFrame): ScratchPoint {
  return { x: clamp((x - frame.x) / frame.width), y: clamp((y - frame.y) / frame.height) };
}

export function projectScratchPoint(point: ScratchPoint, frame: ScratchFrame): ScratchPoint {
  return { x: frame.x + point.x * frame.width, y: frame.y + point.y * frame.height };
}

export function movedScratchPoint(last: ScratchPoint, next: ScratchPoint, frame: ScratchFrame): boolean {
  return Math.hypot((next.x - last.x) * frame.width, (next.y - last.y) * frame.height) >= 1.5;
}

export function scratchPointsAvailable(pages: ReadonlyMap<string, ScratchPage>): number {
  let points = 0;
  let strokes = 0;
  for (const page of pages.values()) {
    strokes += page.strokes.length;
    for (const stroke of page.strokes) points += stroke.points.length;
  }
  return strokes < STROKE_LIMIT ? Math.max(0, POINT_LIMIT - points) : 0;
}

export function undoScratchStroke(page: ScratchPage): ScratchPage | undefined {
  if (page.strokes.length <= 1) return undefined;
  return { ...page, strokes: page.strokes.slice(0, -1) };
}
