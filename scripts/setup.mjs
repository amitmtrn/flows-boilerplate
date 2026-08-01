#!/usr/bin/env node
/**
 * One-shot bootstrap: install both packages and create .env files from their examples.
 *
 * Run:  npm run setup
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    console.error(`\n✖ "${command} ${args.join(' ')}" failed in ${cwd}`);
    process.exit(result.status ?? 1);
  }
}

function seedEnv(pkg) {
  const example = join(ROOT, pkg, '.env.example');
  const target = join(ROOT, pkg, '.env');
  if (!existsSync(example)) return;
  if (existsSync(target)) {
    console.log(`• ${pkg}/.env already exists — left untouched`);
    return;
  }
  copyFileSync(example, target);
  console.log(`• created ${pkg}/.env from .env.example — fill in the blanks`);
}

for (const pkg of ['server', 'client']) {
  console.log(`\n▸ installing ${pkg} dependencies`);
  run('npm', ['install'], join(ROOT, pkg));
  seedEnv(pkg);
}

console.log('\n✔ setup complete. Next: fill in server/.env and client/.env, then `npm run dev`.');
