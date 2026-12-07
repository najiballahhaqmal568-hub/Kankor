import type { GradeLevel } from '../data/schema';
import { faNum } from '../lib/format';

export default function GradeLabel({ grade }: { grade?: GradeLevel }) {
  if (grade === undefined) return null;
  return <span className="grade-label">صنف {faNum(grade)}</span>;
}
