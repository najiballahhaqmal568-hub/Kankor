import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { read, root, sha } from './evidence.mjs';
import { questionErrors } from './gate.mjs';

// A hold prevents new guidance. It does not change an inherited answer key or its rollout state.
export const holds = {
  q49: 'Check the disulfide group, oxidation numbers and the assumed reaction.',
  'r1-q49': 'Reconcile the disulfide oxidation numbers with the inherited key.',
  q50: 'Check the stated count of essential amino acids and the classification convention.',
  'r1-q50': 'Check the count and age dependence against the actual textbook.',
  q51: 'Physical state depends on temperature and molecular structure.',
  'r1-q51': 'Check the temperature, isomer and boundary at 16 carbon atoms.',
  q53: 'Check whether the named sugar class covers the full wording.',
  q71: 'The substrate and metabolic stage are unspecified.',
  q79: 'Check whether the options describe a whole nephron or just its tubules.',
  'r1-q44': 'Distinguish bonds inside molecules from forces between molecules.',
  'r1-q46': 'The structural drawing omits hydrogens. Verify the original options.',
  'r1-q21': 'Disabled by owner. Excluded from learner coverage and review batches.',
};

export function solutionCoverage() {
  const rows = [];
  const ids = new Set();
  const add = (pack, q) => {
    if (ids.has(q.id)) throw Error('Repeated question ID ' + q.id);
    ids.add(q.id);
    const errors = questionErrors(q);
    const hold = pack === 'core' ? holds[q.id.replace(/^rahnamoon-1405-/, '')] : undefined;
    const enabled = q.verified === true;
    const mode = !enabled ? 'disabled' : hold ? 'hold' : q.worked_solution ? 'calculation'
      : q.verbal_steps ? 'verbal' : q.subject === 'تاریخ' ? 'explanation' : 'unclassified';
    if (hold && (q.verbal_steps || q.worked_solution)) errors.push('unresolved hold');
    if (enabled && q.worked_solution && !q.worked_solution.narration?.trim()) errors.push('missing narration');
    rows.push({ id: q.id, pack, subject: q.subject, language: q.language, enabled, mode,
      steps: q.worked_solution?.steps?.length ?? q.verbal_steps?.length ?? 0,
      checks: errors.join(' / ') || 'structure OK', review: hold ?? '' });
  };
  for (const q of read('src/data/bank/questions.json').questions) add('core', q);
  for (const pack of read('public/packs/manifest.json').packs) {
    const bytes = readFileSync(root + 'public/' + pack.url);
    const data = JSON.parse(bytes);
    if (sha(bytes) !== pack.sha256 || pack.sizeBytes !== bytes.length || data.length !== pack.questionCount ||
        data.filter(q => q.verified === true).length !== pack.verifiedCount) throw Error('Pack mismatch ' + pack.id);
    for (const q of data) add(pack.id, q);
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = solutionCoverage();
  if (process.argv.includes('--csv')) {
    const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
    console.log(Object.keys(rows[0]).join(','));
    for (const row of rows) console.log(Object.values(row).map(quote).join(','));
  } else {
    const counts = new Map();
    for (const row of rows) {
      if (!counts.has(row.pack)) counts.set(row.pack, {});
      const modes = counts.get(row.pack);
      modes[row.mode] = (modes[row.mode] ?? 0) + 1;
    }
    for (const [pack, modes] of counts) {
      console.log(pack, modes);
    }
  }
  if (rows.some(r => r.checks !== 'structure OK' || r.mode === 'unclassified')) process.exitCode = 1;
}
