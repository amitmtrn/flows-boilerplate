#!/usr/bin/env node
/**
 * Run the server (:3000) and the client dev server (:8080) together.
 * Output is prefixed per process; Ctrl-C stops both.
 *
 * Run:  npm run dev
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const targets = [
  { name: 'server', color: '\x1b[36m', cwd: join(ROOT, 'server') },
  { name: 'client', color: '\x1b[35m', cwd: join(ROOT, 'client') },
];

const children = [];
let shuttingDown = false;

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill('SIGTERM');
  process.exit(code);
}

for (const { name, color, cwd } of targets) {
  const child = spawn('npm', ['run', 'dev'], { cwd, shell: process.platform === 'win32' });
  children.push(child);

  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) => {
    stream.on('data', (chunk) => {
      const lines = chunk.toString().split('\n').filter((line) => line.length > 0);
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);

  child.on('exit', (code) => {
    if (!shuttingDown) console.error(`${prefix}exited with code ${code}`);
    shutdown(code ?? 1);
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
