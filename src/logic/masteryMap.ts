import type { CurriculumNode, GradeLevel, Question, SrsCard, SubjectId } from '../data/schema';
import { SM2_DAY_MS } from './sm2';
import { indexStudyEvidence, type StudyEvidence } from './studyEvidence';

export const REPAIR_LIMIT = 6;
export const REPAIR_MINUTES = 3;
const MIN_MASTERY_ANSWERS = 2;
const MASTERY_ACCURACY = 0.7;
const OVERDUE_DAYS = 7;
const INACTIVE_DAYS = 21;

export const MASTERY_STATUSES = ['no_content', 'unstarted', 'rusting', 'mastered', 'fragile'] as const;
export type MasteryStatus = typeof MASTERY_STATUSES[number];

type MasteryQuestion = Pick<Question, 'id' | 'curriculum_node_id' | 'subject' | 'source_type'>;
type ReviewDue = Pick<SrsCard, 'questionId' | 'dueDate'>;

interface EvidenceInput<Q extends MasteryQuestion = MasteryQuestion> {
  questions: readonly Q[];
  answers: readonly StudyEvidence[];
  srsCards: readonly ReviewDue[];
  nowMs: number;
}

function indexMastery<Q extends MasteryQuestion>({ questions, answers, srsCards, nowMs }: EvidenceInput<Q>) {
  const nodeByQuestion = new Map<string, string>();
  const byNode = new Map<string, { questions: Q[]; answers: StudyEvidence[] }>();
  const dueByQuestion = new Map(srsCards.map(({ questionId, dueDate }) => [questionId, dueDate]));
  const { ordered, byQuestion } = indexStudyEvidence(answers, nowMs);
  for (const question of questions) {
    if (nodeByQuestion.has(question.id)) continue;
    nodeByQuestion.set(question.id, question.curriculum_node_id);
    const group = byNode.get(question.curriculum_node_id);
    if (group) group.questions.push(question);
    else byNode.set(question.curriculum_node_id, { questions: [question], answers: [] });
  }
  for (const answer of ordered) {
    const nodeId = nodeByQuestion.get(answer.questionId);
    if (nodeId) byNode.get(nodeId)?.answers.push(answer);
  }
  return { byNode, byQuestion, dueByQuestion };
}

function measureNode(questions: readonly MasteryQuestion[], answers: readonly StudyEvidence[],
  dueByQuestion: ReadonlyMap<string, number>, nowMs: number) {
  let correct = 0;
  let independentCorrect = 0;
  let previouslyMastered = false;
  for (const [index, answer] of answers.entries()) {
    correct += Number(answer.correct);
    independentCorrect += Number(answer.correct && !answer.guessed);
    const count = index + 1;
    if (count >= MIN_MASTERY_ANSWERS && independentCorrect / count >= MASTERY_ACCURACY) previouslyMastered = true;
  }
  const attempts = answers.length;
  const accuracy = attempts ? correct / attempts : undefined;
  const lastPracticedAt = answers[attempts - 1]?.answeredAt;
  const overdue = questions.some(({ id }) => (dueByQuestion.get(id) ?? Infinity) < nowMs - OVERDUE_DAYS * SM2_DAY_MS);
  const inactive = lastPracticedAt !== undefined && lastPracticedAt < nowMs - INACTIVE_DAYS * SM2_DAY_MS;
  let status: MasteryStatus;
  if (!questions.length) status = 'no_content';
  else if (!attempts) status = 'unstarted';
  else if (previouslyMastered && (overdue || inactive)) status = 'rusting';
  else if (attempts >= MIN_MASTERY_ANSWERS && independentCorrect / attempts >= MASTERY_ACCURACY) status = 'mastered';
  else status = 'fragile';
  return { status, attempts, accuracy, lastPracticedAt, installedQuestionCount: questions.length,
    realFormCount: questions.filter(({ source_type }) => source_type === 'kankor_form').length };
}

export function computeMasteryMap({ nodes, ...input }: EvidenceInput & { nodes: readonly CurriculumNode[] }) {
  // The first appearance of each subject is its canonical order in the curriculum file.
  const subjectOrder = new Map([...new Set(nodes.map(({ subject }) => subject))].map((subject, index) => [subject, index]));
  const { byNode, dueByQuestion } = indexMastery(input);
  const ordered = [...nodes].sort((a, b) => subjectOrder.get(a.subject)! - subjectOrder.get(b.subject)! ||
    a.grade - b.grade || a.order - b.order);
  const entries = ordered.map((node) => {
    const evidence = byNode.get(node.id);
    return { node, ...measureNode(evidence?.questions ?? [], evidence?.answers ?? [], dueByQuestion, input.nowMs) };
  });
  const bySubject = new Map<SubjectId, Map<GradeLevel, typeof entries>>();
  const counts = { no_content: 0, unstarted: 0, rusting: 0, mastered: 0, fragile: 0 };
  for (const entry of entries) {
    counts[entry.status]++;
    const { subject, grade } = entry.node;
    const grades = bySubject.get(subject) ?? new Map<GradeLevel, typeof entries>();
    const rows = grades.get(grade) ?? [];
    rows.push(entry);
    grades.set(grade, rows);
    bySubject.set(subject, grades);
  }
  return { entries, bySubject, totalNodesCount: entries.length, installedNodesCount: entries.length - counts.no_content,
    masteredCount: counts.mastered, rustingCount: counts.rusting, fragileCount: counts.fragile,
    unstartedCount: counts.unstarted, noContentCount: counts.no_content };
}

export function selectRepairQuestions<Q extends MasteryQuestion>(nodeId: string | null, questions: readonly Q[],
  answers: readonly StudyEvidence[], srsCards: readonly ReviewDue[], nowMs: number, limit = REPAIR_LIMIT): Q[] {
  const { byNode, byQuestion, dueByQuestion } = indexMastery({ questions, answers, srsCards, nowMs });
  const candidates = [...byNode].flatMap(([id, group]) => {
    const included = nodeId === null
      ? measureNode(group.questions, group.answers, dueByQuestion, nowMs).status === 'rusting'
      : id === nodeId;
    return included ? group.questions : [];
  });
  const ranked = candidates.map((question) => {
    const history = byQuestion.get(question.id) ?? [];
    const due = dueByQuestion.get(question.id);
    if (due !== undefined && due <= nowMs) return { question, rank: 0, order: due };
    let wrong: StudyEvidence | undefined;
    for (const answer of history) if (!answer.correct) wrong = answer;
    if (wrong) return { question, rank: 1, order: -(wrong.answeredAt ?? 0) };
    if (!history.length) return { question, rank: 2, order: 0 };
    // An inactive node can have only previously correct answers and no review cards.
    return { question, rank: 3, order: history[history.length - 1].answeredAt ?? 0 };
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order || a.question.id.localeCompare(b.question.id))
    .slice(0, Math.max(0, limit)).map(({ question }) => question);
}
