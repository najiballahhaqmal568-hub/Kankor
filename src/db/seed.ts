import { db, type KankorDB } from './db';
import { writePackQuestions } from './packs';
import { ALL_QUESTIONS, BANK_VERSION, validateBank } from '../data/bank';
import type { Question } from '../data/schema';

const BANK_VERSION_KEY = 'bankVersion';
const BANK_ENV_KEY = 'bankEnv';

export async function seedBankIfNeeded(
  database: KankorDB,
  questions: readonly Question[],
  version: number,
  env: 'dev' | 'prod',
): Promise<void> {
  await database.transaction('rw', database.questions, database.meta, database.installedPacks, async () => {
    const metaVersion = await database.meta.get(BANK_VERSION_KEY);
    const metaEnv = await database.meta.get(BANK_ENV_KEY);
    const currentVersion = typeof metaVersion?.value === 'number' ? metaVersion.value : 0;
    if (currentVersion >= version && metaEnv?.value === env && await database.installedPacks.get('core')) return;

    await database.questions.where('packId').equals('core').delete();
    await database.questions.filter((question) => !question.packId).delete();
    await writePackQuestions(database, questions.map((question) => ({
      ...question, source_type: question.source_type ?? 'bank', packId: 'core',
    })));
    await database.installedPacks.put({
      packId: 'core',
      subject: 'core',
      version,
      questionCount: questions.length,
      installedAt: Date.now(),
      bundled: true,
    });
    await database.meta.bulkPut([
      { key: BANK_VERSION_KEY, value: version },
      { key: BANK_ENV_KEY, value: env },
    ]);
  });
}

export async function seedIfNeeded(): Promise<void> {
  if (import.meta.env.DEV) {
    const errors = validateBank(ALL_QUESTIONS);
    if (errors.length) console.warn('اعتبارسنجی بانک سؤالات:', errors);
  }
  await seedBankIfNeeded(db, ALL_QUESTIONS, BANK_VERSION, import.meta.env.DEV ? 'dev' : 'prod');
}
