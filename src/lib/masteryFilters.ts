import { getLessonBrief } from '../data/lessonBriefs';
import type { GradeLevel, SubjectId } from '../data/schema';
import type { computeMasteryMap, MasteryStatus } from '../logic/masteryMap';
import { normalizeSearchText } from './searchNormalize';

type Curriculum = ReturnType<typeof computeMasteryMap>;
interface Filters {
  query: string;
  grade: string;
  status: string;
}

// Keep the original teaching order. Status counts describe the grade and search
// results before a status is selected, so switching status always stays possible.
export function filterMasteryLessons(map: Curriculum, filters: Filters, subjectLabel: (id: SubjectId) => string) {
  const search = normalizeSearchText(filters.query);
  const matches = (label: string) => normalizeSearchText(label).includes(search);
  const counts = new Map<MasteryStatus, number>();
  let candidateCount = 0;
  let resultCount = 0;
  const subjects = [];
  for (const [id, grades] of map.bySubject) {
    const names = [normalizeSearchText(id), normalizeSearchText(subjectLabel(id))];
    const exact = !!search && names.includes(search);
    const wholeSubject = !search || names.some(name => name.includes(search));
    const groups: { grade: GradeLevel; shown: Curriculum['entries'] }[] = [];
    let available = 0;
    let total = 0;
    for (const [grade, entries] of grades) {
      if (filters.grade && String(grade) !== filters.grade) continue;
      const shown = entries.filter(({ node, status, installedQuestionCount }) => {
        if (!wholeSubject && !matches(node.title) && !node.aliases?.some(matches)
          && !matches(getLessonBrief(node.id)?.titlePs ?? '')) return false;
        counts.set(status, (counts.get(status) ?? 0) + 1);
        candidateCount++;
        if (filters.status && filters.status !== status) return false;
        if (installedQuestionCount) available++;
        return true;
      });
      if (shown.length) groups.push({ grade, shown });
      total += shown.length;
    }
    if (total) subjects.push({ id, groups, available, total, exact });
    resultCount += total;
  }
  // An exact subject (e.g. History) takes precedence over a matching lesson
  // in another subject, while the remaining matches keep curriculum order.
  subjects.sort((a, b) => Number(b.exact) - Number(a.exact));
  return { subjects, counts, candidateCount, resultCount };
}
