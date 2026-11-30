#!/usr/bin/env node
/**
 * Bundle-size budget for the UI-flows runtime.
 *
 * `vite.config.ts` puts @codeinkit/flows/core, @codeinkit/dom-trigger and @codeinkit/flows-hoa
 * (plus `debug`, the one dependency of flows core) into their own chunk, `vendor-flows`. This
 * script builds in memory (nothing is written to dist/), gzips that chunk and fails when it is
 * over the budget.
 *
 * Run:  npm run size
 */
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const CHUNK = 'vendor-flows';
/** gzip bytes. Measured 12.94 kB when the budget was set; raise it on purpose, not by accident. */
const BUDGET = 14_000;

/** 1 kB = 1000 bytes, the unit Vite prints in its build output. */
const kb = (bytes) => `${(bytes / 1000).toFixed(2)} kB`;

/** `…/node_modules/@codeinkit/flows/dist/core.js` → `@codeinkit/flows` */
function packageOf(id) {
  const match = /node_modules\/((?:@[^/]+\/)?[^/]+)\/(?!.*node_modules\/)/.exec(id.replace(/\\/g, '/'));
  return match ? match[1] : id.startsWith('\0') ? '(bundler helpers)' : '(app)';
}

const result = await build({ logLevel: 'warn', build: { write: false } });
const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
const chunk = outputs.find((o) => o.type === 'chunk' && o.name === CHUNK);

if (!chunk) {
  console.error(`✖ no "${CHUNK}" chunk in the build. Check manualChunks in vite.config.ts.`);
  process.exit(1);
}

const raw = Buffer.byteLength(chunk.code);
const gzip = gzipSync(chunk.code, { level: 9 }).length;

const byPackage = new Map();
for (const [id, mod] of Object.entries(chunk.modules)) {
  byPackage.set(packageOf(id), (byPackage.get(packageOf(id)) ?? 0) + mod.renderedLength);
}
const rendered = [...byPackage.values()].reduce((a, b) => a + b, 0) || 1;

console.log(`${CHUNK}: ${kb(raw)} minified, ${kb(gzip)} gzip (budget ${kb(BUDGET)})`);
for (const [name, bytes] of [...byPackage].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${name.padEnd(26)} ${String(Math.round((bytes / rendered) * 100)).padStart(3)} % of the chunk (≈ ${kb((bytes / rendered) * gzip)} gzip)`);
}

if (gzip > BUDGET) {
  console.error(`✖ ${CHUNK} is ${kb(gzip - BUDGET)} over its gzip budget.`);
  process.exit(1);
}
console.log(`✔ within budget (${kb(BUDGET - gzip)} to spare)`);
