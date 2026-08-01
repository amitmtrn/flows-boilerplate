#!/usr/bin/env node
/**
 * Build the web bundle for a native target and sync it into the Capacitor project.
 *
 * Run:  npm run mobile -- android            (dev API)
 *       npm run mobile -- ios --prod         (prod API)
 *
 * The native projects are NOT checked in. Create them once with:
 *       cd client && npx cap add android
 *       cd client && npx cap add ios
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = join(ROOT, 'client');

const args = process.argv.slice(2);
const platform = args.find((arg) => arg === 'android' || arg === 'ios');
const isProd = args.includes('--prod');

if (!platform) {
  console.error('Usage: npm run mobile -- <android|ios> [--prod]');
  process.exit(1);
}

if (!existsSync(join(CLIENT, platform))) {
  console.error(`✖ client/${platform} does not exist. Create it first:\n`);
  console.error(`    cd client && npx cap add ${platform}\n`);
  process.exit(1);
}

function run(command, args, env = {}) {
  console.log(`\n▸ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: CLIENT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('npm', ['run', isProd ? 'build:mobile:prod' : 'build:mobile:dev']);
run('npx', ['cap', 'sync', platform], { CAP_PLATFORM: platform });

console.log(`\n✔ ${platform} synced. Open it with: cd client && npx cap open ${platform}`);
