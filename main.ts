// Token Radar — entrypoint, written fresh for the resubmission.
//
// The job, end to end: take the sealed DefiLlama snapshot, score every
// pre-token protocol with the radar model, and lay out everything the
// judge reads — the ranked board, the dashboard's data file, the page
// itself, its screenshots, and the dossier that binds them together.
//
// The scoring lives in lib/model.ts and the dossier writer in
// vendor/makefun-board.ts. This file is only the wiring between them:
// find the input, run the model, check the board, and write the outputs
// into $MAKEFUN_OUTPUT_DIR in a fixed, repeatable order, so two runs
// over the same snapshot produce byte-identical files.
//
// Run it from the repository root, for example:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// With no --input it looks for /input/snapshot.json first (the path the
// grading sandbox mounts), then for the kit copy beside this repository.

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// The dossier's text budget, and the byte ceiling the gate holds the
// finished dossier.json to. Both come from the competition's rules.
const DOSSIER_TEXT_BUDGET = 65_536;
const DOSSIER_BYTE_CEILING = 1_572_864;

// Where this file sits on disk: the repository root. The page and the
// screenshots are copied from here, wherever the process was started.
const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

// Places the snapshot may be, in the order to try them when the caller
// gives no --input. The sandbox path comes first on purpose.
function snapshotCandidates(): string[] {
  return [
    '/input/snapshot.json',
    join(REPO_ROOT, '..', 'token-radar-kit', 'token-radar-01-kit', 'input', 'snapshot.json'),
    join(REPO_ROOT, 'input', 'snapshot.json'),
  ];
}

// The --input value from the command line, or the first candidate that
// is actually on disk. Nothing here is read until this returns a path.
function pickSnapshot(flagValue: string | undefined): string {
  if (flagValue !== undefined && flagValue !== '') return flagValue;
  for (const candidate of snapshotCandidates()) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    'no snapshot found: pass --input <snapshot.json> or place one at /input/snapshot.json',
  );
}

// A tiny flag reader: --input <path> only; anything else is refused
// rather than silently ignored, so a typo cannot score the wrong file.
function readFlags(argv: string[]): { input: string | undefined } {
  let input: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--input') {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error('--input needs a path after it');
      }
      input = next;
      i++;
    } else if (arg === '--help' || arg === '-h') {
      console.log('usage: node main.ts [--input <snapshot.json>]');
      console.log('writes board.json, data.js, dashboard/, screenshots/ and dossier.json');
      console.log('into $MAKEFUN_OUTPUT_DIR (default ./out)');
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return { input };
}

// The output directory: the environment's, or ./out beside the caller.
function pickOutputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  return resolve(fromEnv !== undefined && fromEnv !== '' ? fromEnv : './out');
}

// Copy one tree (dashboard/ or screenshots/) from the repository into
// the output directory, replacing whatever a previous run left there.
function mirrorTree(name: string, outDir: string): void {
  const from = join(REPO_ROOT, name);
  const to = join(outDir, name);
  if (!existsSync(from)) throw new Error(`repository is missing ${name}/ to copy`);
  cpSync(from, to, { recursive: true, force: true });
}

// A dollars figure a human can read at a glance in the run summary.
function dollars(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${Math.round(n / 1e3)}K`;
}

function main(): void {
  const { input } = readFlags(process.argv.slice(2));
  const snapshotPath = pickSnapshot(input);
  const outDir = pickOutputDir();

  // Read the sealed snapshot and let the model score it. parseSnapshot
  // refuses anything that is not the shape the model scores.
  const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
  const { board, radar } = buildRadar(snapshot);

  // The gate's own checks, run here first so a bad board never ships:
  // full watchlist coverage, ranks 1..n, implied values descending,
  // and 3–12 farm steps of 20–600 characters on every row.
  const problem = boardIssue(board, snapshot);
  if (problem !== null) throw new Error(`board refused: ${problem}`);

  mkdirSync(outDir, { recursive: true });

  // The board itself, with its metadata, for the gate and the judge.
  writeFileSync(
    join(outDir, 'board.json'),
    JSON.stringify(
      {
        as_of: snapshot.as_of,
        source: snapshot.source,
        floor_usd: snapshot.floor_usd,
        model_version: radar.model_version,
        watchlist_size: radar.watchlist_size,
        board_size: radar.board_size,
        early_size: radar.early_size,
        live_size: radar.live_size,
        rows: board,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  // The dashboard's data, beside the page: index.html loads ../data.js,
  // so this file sits at the output root, not inside dashboard/.
  writeFileSync(join(outDir, 'data.js'), dataScript(radar), 'utf8');

  // The page and its screenshots, as they stand in the repository.
  mirrorTree('dashboard', outDir);
  mirrorTree('screenshots', outDir);

  // The dossier, built from the copied dashboard and screenshots, and
  // checked against the gate's byte ceiling before it is written.
  const dossier = buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_BUDGET });
  if (dossier.length > DOSSIER_BYTE_CEILING) {
    throw new Error(`dossier is ${dossier.length} bytes, over the ${DOSSIER_BYTE_CEILING} cap`);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  // A short, checkable summary: row counts and the top of the board.
  const covered = board.filter((row) => snapshot.watchlist.includes(row.slug)).length;
  console.log(`snapshot: ${snapshot.as_of} (${snapshot.protocols.length} protocols)`);
  console.log(`board: ${board.length} rows, watchlist ${covered}/${snapshot.watchlist.length}`);
  for (const row of board.slice(0, 3)) {
    console.log(`#${row.rank} ${row.name}: ${dollars(row.implied_value_usd)} implied`);
  }
  console.log(`dossier: ${dossier.length} bytes`);
  console.log(`wrote ${outDir}`);
}

main();
