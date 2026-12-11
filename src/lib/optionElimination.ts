const NO_MARKS: readonly number[] = [];

export function createOptionElimination() {
  const marks: Record<string, number[]> = Object.create(null);

  function restore(questionId: string, index: number): boolean {
    const current = marks[questionId];
    if (!current?.includes(index)) return false;
    const updated = current.filter((value) => value !== index);
    if (updated.length > 0) marks[questionId] = updated;
    else delete marks[questionId];
    return true;
  }

  return {
    get(questionId: string): readonly number[] {
      return marks[questionId] ?? NO_MARKS;
    },
    toggle(questionId: string, index: number, locked = false): 'marked' | 'restored' | undefined {
      if (locked) return undefined;
      if (restore(questionId, index)) return 'restored';
      marks[questionId] = [...(marks[questionId] ?? NO_MARKS), index];
      return 'marked';
    },
    restore,
    clear() {
      for (const id of Object.keys(marks)) delete marks[id];
    },
  };
}

let exam: { attemptId: string; options: ReturnType<typeof createOptionElimination> } | undefined;

export function examOptionElimination(attemptId: string) {
  if (exam?.attemptId !== attemptId) exam = { attemptId, options: createOptionElimination() };
  return exam.options;
}

export function clearExamOptionElimination(attemptId?: string) {
  if (attemptId === undefined || exam?.attemptId === attemptId) {
    exam?.options.clear();
    exam = undefined;
  }
}
