import type { ScratchPages } from '../logic/scratchpad';

let notebook: { attemptId: string; pages: ScratchPages } | undefined;

export function examScratchPages(attemptId: string): ScratchPages {
  if (notebook?.attemptId !== attemptId) notebook = { attemptId, pages: new Map() };
  return notebook.pages;
}

export function clearExamScratch(attemptId?: string) {
  if (attemptId === undefined || notebook?.attemptId === attemptId) {
    notebook?.pages.clear();
    notebook = undefined;
  }
}
