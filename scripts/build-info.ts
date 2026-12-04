// Generează marca de timp ISO a construcției, importată de subsolul aplicației.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Conținutul fișierului generat, cu ISO-ul momentului curent. */
function buildFile(stamp: string): string {
  return [
    '/** Generat de scripts/build-info.ts; nu se editează manual. */',
    `export const BUILD_TIME: string = '${stamp}';`,
    '',
  ].join('\n');
}

const root: string = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const target: string = resolve(root, 'src/app/core/build-info.generated.ts');
writeFileSync(target, buildFile(new Date().toISOString()), 'utf8');
