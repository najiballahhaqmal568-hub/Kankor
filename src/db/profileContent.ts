import Dexie from 'dexie';
import { BANK_ENV_KEY, BANK_VERSION_KEY, KankorDB, db } from './db';

let registryDatabase: KankorDB | undefined;

export function writeProfileRegistry<T>(write: () => T): Promise<T> {
  const registry = registryDatabase ??= db.name === 'kankor' ? db : new KankorDB();
  return registry.transaction('rw', registry.meta, async () => {
    // Wait for this transaction to acquire the same IndexedDB scope in every tab.
    await registry.meta.get(BANK_VERSION_KEY);
    return write();
  });
}

export async function copyProfileContent(profileId: string): Promise<() => Promise<void>> {
  const destination = new KankorDB(profileId);
  if (await Dexie.exists(destination.name)) throw new Error('Profile database already exists.');

  const { packs, questions, seedMeta } = await db.transaction('r', db.installedPacks, db.questions, db.meta, async () => {
    const packs = await db.installedPacks.toArray();
    return {
      packs,
      questions: await db.questions.where('packId').anyOf(packs.map(({ packId }) => packId)).toArray(),
      seedMeta: await db.meta.where('key').anyOf([BANK_VERSION_KEY, BANK_ENV_KEY]).toArray(),
    };
  });

  try {
    await destination.transaction('rw', destination.questions, destination.installedPacks, destination.meta, async () => {
      await destination.questions.bulkAdd(questions);
      await destination.installedPacks.bulkAdd(packs);
      await destination.meta.bulkAdd(seedMeta);
    });
  } catch (error) {
    await destination.delete().catch(() => undefined);
    throw error;
  } finally {
    destination.close();
  }

  return () => destination.delete();
}
