export type Ink = 'ink' | 'accent' | 'alert';
export interface ScratchStroke {
  ink: Ink | 'eraser';
  /** Normalized x/y pairs, so resizing the canvas can replay the drawing. */
  points: number[];
}

let notebook: { attemptId: string; pages: Map<string, ScratchStroke[]> } | undefined;

export function examScratchPages(attemptId: string): Map<string, ScratchStroke[]> {
  if (notebook?.attemptId !== attemptId) notebook = { attemptId, pages: new Map() };
  return notebook.pages;
}

export function clearExamScratch(attemptId?: string) {
  if (attemptId === undefined || notebook?.attemptId === attemptId) {
    notebook?.pages.clear();
    notebook = undefined;
  }
}
