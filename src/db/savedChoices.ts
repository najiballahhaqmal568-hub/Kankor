import { getCutoffProgram } from '../data/cutoffs';
import { MAX_CHOICES } from '../logic/choiceSimulator';
import { db } from './db';

export interface SavedChoice {
  programId: string;
  rank: number;
}

const META_KEY = 'saved-cutoff-choices';

export function sanitizeSavedChoices(value: unknown): SavedChoice[] {
  if (!Array.isArray(value)) return [];
  const ordered: SavedChoice[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { programId, rank } = item as Record<string, unknown>;
    if (typeof programId === 'string' && getCutoffProgram(programId) &&
        typeof rank === 'number' && Number.isInteger(rank) && rank >= 1 && rank <= MAX_CHOICES) {
      ordered.push({ programId, rank });
    }
  }
  ordered.sort((a, b) => a.rank - b.rank);
  const ranks = new Set<number>();
  const programs = new Set<string>();
  const valid: SavedChoice[] = [];
  for (const choice of ordered) {
    if (ranks.has(choice.rank) || programs.has(choice.programId)) continue;
    ranks.add(choice.rank);
    programs.add(choice.programId);
    valid.push({ programId: choice.programId, rank: valid.length + 1 });
  }
  return valid;
}

export async function getSavedChoices(): Promise<SavedChoice[]> {
  const record = await db.meta.get(META_KEY);
  if (typeof record?.value !== 'string') return [];
  try {
    return sanitizeSavedChoices(JSON.parse(record.value));
  } catch {
    return [];
  }
}

export async function replaceSavedChoices(value: unknown): Promise<void> {
  const choices = sanitizeSavedChoices(value);
  if (choices.length) await db.meta.put({ key: META_KEY, value: JSON.stringify(choices) });
  else await db.meta.delete(META_KEY);
}

type ChoiceAction = { type: 'add' | 'remove'; programId: string } |
  { type: 'move'; programId: string; direction: -1 | 1 };

export function editSavedChoices(action: ChoiceAction): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const ids = (await getSavedChoices()).map(({ programId }) => programId);
    const index = ids.indexOf(action.programId);
    if (action.type === 'add') {
      if (index !== -1 || ids.length >= MAX_CHOICES || !getCutoffProgram(action.programId)) return;
      ids.push(action.programId);
    } else if (action.type === 'remove') {
      if (index === -1) return;
      ids.splice(index, 1);
    } else if (action.type === 'move') {
      const next = index + action.direction;
      if (index === -1 || next < 0 || next >= ids.length) return;
      [ids[index], ids[next]] = [ids[next], ids[index]];
    }
    await replaceSavedChoices(ids.map((programId, position) => ({ programId, rank: position + 1 })));
  });
}
