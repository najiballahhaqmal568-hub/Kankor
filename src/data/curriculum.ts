import curriculum from './curriculum.json';
import type { CurriculumFile, CurriculumNode, GradeLevel, SubjectId } from './schema';

const file = curriculum as CurriculumFile;
export const CURRICULUM_GRADES: readonly GradeLevel[] = [10, 11, 12];

export const CURRICULUM_SCHEMA_VERSION = file.schema_version;
export const ALL_CURRICULUM_NODES: readonly CurriculumNode[] = file.nodes;

const nodesById = new Map(ALL_CURRICULUM_NODES.map((node) => [node.id, node]));
const nodesBySubject = new Map<SubjectId, CurriculumNode[]>();
for (const node of ALL_CURRICULUM_NODES) {
  const subjectNodes = nodesBySubject.get(node.subject);
  if (subjectNodes) subjectNodes.push(node);
  else nodesBySubject.set(node.subject, [node]);
}
for (const subjectNodes of nodesBySubject.values()) {
  subjectNodes.sort((a, b) => a.grade - b.grade || a.order - b.order);
}

export function getCurriculumNode(id: string): CurriculumNode | undefined {
  return nodesById.get(id);
}

export function getCurriculumBySubject(subject: SubjectId): CurriculumNode[] {
  return [...(nodesBySubject.get(subject) ?? [])];
}

export function getCurriculumByGrade(subject: SubjectId, grade: GradeLevel): CurriculumNode[] {
  return (nodesBySubject.get(subject) ?? []).filter((node) => node.grade === grade);
}

export function getCurriculumTree(): Record<SubjectId, Record<GradeLevel, CurriculumNode[]>> {
  return Object.fromEntries(
    Array.from(nodesBySubject.keys(), (subject) => [
      subject,
      {
        10: getCurriculumByGrade(subject, 10),
        11: getCurriculumByGrade(subject, 11),
        12: getCurriculumByGrade(subject, 12),
      },
    ]),
  );
}

function normalizeTopic(topic: string): string {
  return topic
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ـ\u064B-\u065F\u0670]/g, '')
    .replace(/[\u200C\u200D\s]+/g, ' ')
    .trim();
}

export function resolveCurriculumNodeId(subject: SubjectId, topicOrNodeId: string): string | undefined {
  const topic = topicOrNodeId.trim();
  const byId = getCurriculumNode(topic);
  if (byId) return byId.subject === subject ? byId.id : undefined;

  const nodes = nodesBySubject.get(subject) ?? [];
  const exactTitles = nodes.filter((node) => node.title === topic);
  if (exactTitles.length > 0) return exactTitles.length === 1 ? exactTitles[0].id : undefined;

  const normalized = normalizeTopic(topic);
  if (!normalized) return undefined;
  const matches = nodes.filter(
    (node) => normalizeTopic(node.title) === normalized ||
      node.aliases?.some((alias) => normalizeTopic(alias) === normalized),
  );
  // اگر یک نام به چند فصل اشاره کند، نگاشت خودکار انجام نمی‌شود.
  return matches.length === 1 ? matches[0].id : undefined;
}

export function validateCurriculum(file: CurriculumFile): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const orders = new Set<string>();

  for (const node of file.nodes) {
    const { id, subject, grade, order, title, kind, estMinutes } = node;
    if (!/^[a-z]+-(10|11|12)-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
      errors.push(`${id}: قالب شناسهٔ فصل معتبر نیست`);
    }
    if (ids.has(id)) errors.push(`${id}: شناسهٔ تکراری`);
    ids.add(id);

    if (!CURRICULUM_GRADES.includes(grade)) errors.push(`${id}: صنف معتبر نیست (${grade})`);
    if (!Number.isInteger(order) || order <= 0) errors.push(`${id}: ترتیب باید عدد صحیح مثبت باشد`);
    const orderKey = JSON.stringify([subject, grade, order]);
    if (orders.has(orderKey)) errors.push(`${id}: ترتیب ${order} در ${subject}، صنف ${grade} تکراری است`);
    orders.add(orderKey);

    if (!title.trim()) errors.push(`${id}: عنوان خالی است`);
    if (kind !== 'practice' && kind !== 'memorization') errors.push(`${id}: نوع فصل معتبر نیست`);
    if (!Number.isInteger(estMinutes) || estMinutes < 60 || estMinutes > 240) {
      errors.push(`${id}: زمان تخمینی باید عدد صحیح بین ۶۰ و ۲۴۰ دقیقه باشد`);
    }
  }

  return errors;
}
