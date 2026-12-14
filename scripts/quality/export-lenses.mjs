import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { publishAutoVerifiedToPack } from '../factory-pipeline.mjs';
import { digest, read } from './evidence.mjs';
import { guardPublication, loadPilot, pilots } from './gate.mjs';
import { lensSolution } from './lens-steps.mjs';

export function buildLensPack() {
  const config = pilots.find(p => p.name === 'lenses');
  const { evidence, items } = loadPilot(config);
  const questions = publishAutoVerifiedToPack(
    read('content/factory/reports/' + config.batch + '.json'),
    read('content/packs/history.json'),
    read('src/data/bank/questions.json').questions,
  );
  if (questions.length !== items.length) throw Error('Incomplete lens pack');
  for (const q of questions) q.worked_solution = lensSolution(evidence.get(q.id).spec);
  guardPublication(questions);
  return {
    format: 'kankor-pack', formatVersion: 1, exportedAt: new Date().toISOString(),
    pack: {
      id: config.batch, subject: 'فزیک', titleDari: 'عدسیه‌های باریک', titlePashto: 'نرۍ عدسیې',
      kind: 'subject', version: 2, questionCount: questions.length, verifiedCount: questions.length,
    },
    sha256: digest(questions), questions,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Expected an output .kankorpack path');
  writeFileSync(process.argv[2], JSON.stringify(buildLensPack()));
}
