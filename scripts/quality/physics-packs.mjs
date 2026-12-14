import { publishAutoVerifiedToPack } from '../factory-pipeline.mjs';
import { digest, read } from './evidence.mjs';
import { guardPublication, loadPilot, pilots, solutionForPilot } from './gate.mjs';

function buildPack(name, titleDari, titlePashto, version) {
  const config = pilots.find(p => p.name === name);
  const { evidence, items } = loadPilot(config);
  const questions = publishAutoVerifiedToPack(
    read('content/factory/reports/' + config.batch + '.json'),
    read('content/packs/history.json'),
    read('src/data/bank/questions.json').questions,
  );
  if (questions.length !== items.length) throw Error('Incomplete pack: ' + name);
  for (const q of questions) {
    q.worked_solution ??= solutionForPilot(config, q.id, evidence.get(q.id).spec);
    if (!q.worked_solution?.narration) throw Error('Missing solution: ' + q.id);
  }
  guardPublication(questions);
  return {
    format: 'kankor-pack', formatVersion: 1, exportedAt: new Date().toISOString(),
    pack: {
      id: config.batch, subject: 'فزیک', titleDari, titlePashto,
      kind: 'subject', version, questionCount: questions.length, verifiedCount: questions.length,
    },
    sha256: digest(questions), questions,
  };
}

export const buildLensPack = () => buildPack('lenses', 'عدسیه‌های باریک', 'نرۍ عدسیې', 3);
export const buildNewtonPack = () => buildPack('newton', 'قوه و قوانین نیوتن', 'قوه او د نیوټن قوانین', 3);
