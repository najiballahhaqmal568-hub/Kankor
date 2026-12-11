import type { Question } from '../data/schema';
import { localStudyDate } from '../lib/dailyGoal';
import type { MasterySummary } from './familyReport';
import { indexStudyEvidence, type StudyEvidence } from './studyEvidence';

export const SOS_QUESTION_LIMIT = 5;
const COMPARISON_SIZE = 10;
const difficultyOrder = ['آسان', 'متوسط', 'دشوار'];

export type SosProof = { kind: 'solved' | 'mastered' | 'days'; count: number } |
  { kind: 'improved'; first: number; recent: number };

export function selectConfidenceQuestions<Q extends Pick<Question, 'id' | 'verified' | 'difficulty'>>(
  questions: readonly Q[], answers: readonly StudyEvidence[], limit = SOS_QUESTION_LIMIT,
): Q[] {
  const known = new Set(answers.filter(({ selectedIndex, correct }) => selectedIndex != null && correct).map(({ questionId }) => questionId));
  return questions.filter(({ verified }) => verified === true).map((question) => {
    const index = difficultyOrder.indexOf(question.difficulty);
    const difficulty = index === -1 ? difficultyOrder.length : index;
    return { question, difficulty, familiar: known.has(question.id) && difficulty < 2 };
  }).sort((a, b) => Number(b.familiar) - Number(a.familiar) || a.difficulty - b.difficulty ||
    a.question.id.localeCompare(b.question.id)).slice(0, Math.max(0, limit)).map(({ question }) => question);
}

export function computeSosSnapshot<Q extends Pick<Question, 'id' | 'verified' | 'difficulty'>>({ answers, questions, masterySummary, nowMs }: {
  answers: readonly StudyEvidence[]; questions: readonly Q[]; masterySummary: Pick<MasterySummary, 'masteredCount'>; nowMs: number;
}) {
  const { ordered } = indexStudyEvidence(answers, nowMs);
  const dated = ordered.filter(({ answeredAt }) => answeredAt !== undefined && Number.isFinite(answeredAt));
  const days = new Set(dated.map(({ answeredAt }) => localStudyDate(answeredAt!))).size;
  const proofs: SosProof[] = [];
  if (ordered.length >= SOS_QUESTION_LIMIT) proofs.push({ kind: 'solved', count: ordered.length });
  if (masterySummary.masteredCount > 0) proofs.push({ kind: 'mastered', count: masterySummary.masteredCount });
  if (dated.length >= 2 * COMPARISON_SIZE) {
    const first = dated.slice(0, COMPARISON_SIZE).filter(({ correct }) => correct).length / COMPARISON_SIZE;
    const recent = dated.slice(-COMPARISON_SIZE).filter(({ correct }) => correct).length / COMPARISON_SIZE;
    if (recent > first) proofs.push({ kind: 'improved', first, recent });
  }
  if (days >= 2) proofs.push({ kind: 'days', count: days });
  return { proofs: proofs.slice(0, 3), questions: selectConfidenceQuestions(questions, ordered) };
}
