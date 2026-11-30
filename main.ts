// DRIFTSTATION's hand-in (Node 22, standard library only). The game is the static tree in game/:
// index.html plus its ES modules, no build step and no network request. This program copies game/
// and screenshots/ into the output directory and writes dossier.json with the vendored make.fun
// library, which the gate rebuilds and compares byte for byte.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The run is deterministic: the same tree always produces the same dossier bytes.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The scorer's caps: the dossier text is capped at 160 KiB, screenshots at four files of 256 KiB,
// game/ at 993 entries and 48 MiB, and index.html at 1 MiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
  console.log(`handed in ${outDir}`);
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(`main.ts: no dossier.json written: ${error.message}`);
  for (const refusal of auditOutput(outDir, caps)) console.error(`  ${refusal}`);
  process.exitCode = 1;
}

/** Every refusal the scorer would find, so a local run names them all instead of the first. */
function auditOutput(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    problems.push('game/ is missing or not a directory');
    return problems;
  }
  let entries = 0;
  let bytes = 0;
  const walk = (relative: string) => {
    for (const item of readdirSync(join(gameDir, relative), { withFileTypes: true })) {
      const path = relative ? `${relative}/${item.name}` : item.name;
      entries += 1;
      if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? 1000)) problems.push(`game/${path} has too long a path`);
      if (item.isSymbolicLink()) problems.push(`game/${path} is a symbolic link`);
      else if (item.isDirectory()) walk(path);
      else if (item.isFile()) {
        const size = lstatSync(join(gameDir, path)).size;
        bytes += size;
        if (path === 'index.html' && size > 1048576) problems.push('game/index.html is over 1 MiB');
      } else problems.push(`game/${path} is not a plain file`);
    }
  };
  walk('');
  if (entries > (caps.game_max_files ?? 993)) problems.push(`game/ holds ${entries} entries (max 993)`);
  if (bytes > (caps.game_max_bytes ?? 50331648)) problems.push(`game/ files total ${bytes} bytes`);

  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing');
    return problems;
  }
  const shots = readdirSync(shotsDir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort();
  if (shots.length < 3 || shots.length > Math.min(caps.screenshots?.max ?? 4, DOSSIER_MAX_IMAGES)) {
    problems.push(`screenshots/ holds ${shots.length} images (need 3 or 4)`);
  }
  for (const name of shots) {
    const path = join(shotsDir, name);
    const size = lstatSync(path).size;
    if (size > Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES)) problems.push(`screenshots/${name} is ${size} bytes`);
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const png = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!png && !jpeg) problems.push(`screenshots/${name} is not a PNG or JPEG`);
  }
  return problems;
}
