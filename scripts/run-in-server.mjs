#!/usr/bin/env node
/**
 * Runs a TypeScript maintenance script from scripts/db/ inside the SERVER's module context.
 *
 * Why this exists: the scripts live at the repo root (outside server/), but they import
 * server code and server dependencies (@codeinkit/flows, mongoose). This runner bridges that:
 *
 *   cwd           = server/                  → `npx ts-node` finds the server's local binary
 *   NODE_PATH     = server/node_modules      → bare imports resolve to the server's deps
 *   TS_NODE_PROJECT = server/tsconfig.json   → the @actions/*, @infra/*, @lib/* and @type/* aliases resolve
 *   transpile-only                           → the script sits outside the server's rootDir,
 *                                              which is a type-check error but not a runtime one
 *
 * Run:  node scripts/run-in-server.mjs db/seed.ts
 *       npm run seed
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SCRIPTS, '..');
const SERVER = join(ROOT, 'server');

const [target, ...forwarded] = process.argv.slice(2);

if (!target) {
  console.error('Usage: node scripts/run-in-server.mjs <path/to/script.ts> [args...]');
  process.exit(1);
}

const scriptPath = resolve(SCRIPTS, target);
if (!existsSync(scriptPath)) {
  console.error(`✖ script not found: ${scriptPath}`);
  process.exit(1);
}

if (!existsSync(join(SERVER, 'node_modules'))) {
  console.error('✖ server dependencies are not installed. Run `npm run setup` first.');
  process.exit(1);
}

const result = spawnSync(
  'npx',
  ['ts-node', '-r', 'tsconfig-paths/register', '-r', 'dotenv/config', scriptPath, ...forwarded],
  {
    cwd: SERVER,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      NODE_PATH: join(SERVER, 'node_modules'),
      TS_NODE_PROJECT: join(SERVER, 'tsconfig.json'),
      TS_NODE_TRANSPILE_ONLY: 'true',
      NODE_NO_WARNINGS: '1',
    },
  },
);

process.exit(result.status ?? 1);
