import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildLensPack, buildNewtonPack } from './physics-packs.mjs';
export { buildLensPack };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Expected an output .kankorpack path');
  writeFileSync(process.argv[2], JSON.stringify(buildLensPack()));
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(buildNewtonPack()));
}
