#!/usr/bin/env node
/**
 * Production build: the client builds into client/dist, the server compiles into server/dist,
 * then the client build is copied to server/dist/spa. Every output is untracked: a build never
 * touches a committed file, and server/dist is self-contained (deploy it on its own).
 *
 * http-trigger serves `staticPath` for any GET it has no /api route for, falling back to
 * index.html — so one Node process serves both the SPA and the API on a single origin.
 * server/index.ts picks dist/spa when it exists and the placeholder (server/static, copied to
 * dist/static by the server build) when it does not.
 *
 * Run:  npm run build
 */
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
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

const from = join(ROOT, 'client', 'dist');
const to = join(ROOT, 'server', 'dist', 'spa');
console.log(`\n▸ copy ${from} → ${to}`);
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });

console.log('\n✔ build complete. Start it with `npm start` (serves API + SPA on :3000).');
