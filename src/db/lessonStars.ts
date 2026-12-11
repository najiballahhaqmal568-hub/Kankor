import { getLessonFormula } from '../data/lessonBriefs';
import { db } from './db';

export interface LessonStar {
  nodeId: string;
  formulaId: string;
}

const META_KEY = 'lesson-formula-stars';

export function sanitizeLessonStars(value: unknown): LessonStar[] {
  if (!Array.isArray(value)) return [];
  const stars = new Map<string, LessonStar>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { nodeId, formulaId } = item as Record<string, unknown>;
    if (typeof nodeId === 'string' && typeof formulaId === 'string' && getLessonFormula(nodeId, formulaId)) {
      stars.set(JSON.stringify([nodeId, formulaId]), { nodeId, formulaId });
    }
  }
  return [...stars.values()];
}

export async function getLessonStars(): Promise<LessonStar[]> {
  const saved = (await db.meta.get(META_KEY))?.value;
  if (typeof saved !== 'string') return [];
  try {
    return sanitizeLessonStars(JSON.parse(saved));
  } catch {
    return [];
  }
}

export async function replaceLessonStars(value: unknown): Promise<void> {
  const stars = sanitizeLessonStars(value);
  if (stars.length) await db.meta.put({ key: META_KEY, value: JSON.stringify(stars) });
  else await db.meta.delete(META_KEY);
}

export async function setLessonStar(star: LessonStar, saved: boolean): Promise<void> {
  if (!getLessonFormula(star.nodeId, star.formulaId)) return;
  await db.transaction('rw', db.meta, async () => {
    const stars = (await getLessonStars()).filter(({ nodeId, formulaId }) =>
      nodeId !== star.nodeId || formulaId !== star.formulaId);
    if (saved) stars.push(star);
    await replaceLessonStars(stars);
  });
}
