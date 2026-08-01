#!/usr/bin/env node
/**
 * Production build: the client emits into server/static, then the server compiles.
 *
 * http-trigger serves `staticPath` for any GET it has no /api route for, falling back to
 * index.html — so one Node process serves both the SPA and the API on a single origin.
 *
 * Run:  npm run build
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function run(command, args, cwd) {
  console.log(`\n▸ ${command} ${args.join(' ')}  (${cwd})`);
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('npm', ['run', 'build:prod'], join(ROOT, 'client'));
run('npm', ['run', 'build'], join(ROOT, 'server'));

console.log('\n✔ build complete. Start it with `npm start` (serves API + SPA on :3000).');
