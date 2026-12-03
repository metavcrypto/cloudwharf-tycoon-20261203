// Cloudwharf Roasters — Harbor Artisan Plaza Tycoon (Node 22, standard library only)
// Copies static offline game/ and real browser screenshots/ to /output and writes /output/dossier.json
// using the unaltered vendored make.fun library.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const scorerCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function handInTycoonEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(rootDir, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(join(rootDir, 'screenshots'))) {
    cpSync(join(rootDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
  }
  const dossierBytes = buildDossier(outputDir, scorerCaps);
  if (dossierBytes.byteLength > 1572864) {
    throw new Error(`dossier.json exceeds 1.5 MiB cap (${dossierBytes.byteLength} bytes)`);
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
}

try {
  handInTycoonEntry();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refusal (${err.limit ?? 'input'}): ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
