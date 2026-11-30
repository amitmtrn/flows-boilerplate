/**
 * Server contract: UI flows reach the server only as `unsafe.server.call('<flowId>', …)`.
 *   • every flow id called anywhere in src/ exists in the generated contract
 *   • contracts.gen.ts is exactly what the generator produces from server/src/flows now
 *
 * The second check loads the server flow files (they value-import only actions, lib and npm
 * packages: no database). It needs the server's dependencies, so it is skipped, loudly, when
 * `server/node_modules` is missing; the server's own jest suite runs the same check.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serverRoutes } from '@/infra/contracts.gen';
import { CONTRACTS_FILE, collectContracts, renderContracts } from '../../../scripts/codegen/contracts';

const SRC = path.resolve(__dirname, '../../src');
const SERVER = path.resolve(__dirname, '../../../server');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const calls = sourceFiles(SRC).flatMap((file) => {
  const text = fs.readFileSync(file, 'utf8');
  return [...text.matchAll(/\bserver\s*\.\s*call\(\s*['"`]([^'"`]+)['"`]/g), ...text.matchAll(/(?<![.\w])call\(\s*['"`]([\w-]+\/[\w-]+)['"`]/g)]
    .map((m) => ({ flowId: m[1]!, file: path.relative(SRC, file) }));
});

describe('server contract', () => {
  it('finds the server calls of the booking example', () => {
    expect([...new Set(calls.map((c) => c.flowId))].sort()).toEqual(['booking/confirm_booking', 'booking/create_booking', 'jobs/get_job']);
  });

  it('every server.call target exists in contracts.gen.ts', () => {
    expect(calls.filter(({ flowId }) => !(flowId in serverRoutes))).toEqual([]);
  });

  it('only actions and infra call the server: never a component, a hook, a flow file or lib', () => {
    const layers = [...new Set(calls.map((c) => c.file.split('/')[0]))].sort();
    expect(layers).toEqual(['actions', 'infra']);
  });

  it('every route has a method and a path without a leading slash or the /api prefix', () => {
    for (const [flowId, route] of Object.entries(serverRoutes)) {
      expect(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], flowId).toContain(route.method);
      expect(route.path, flowId).toMatch(/^(?!\/)(?!api\/)[\w:/-]+$/);
    }
  });
});

describe.skipIf(!fs.existsSync(path.join(SERVER, 'node_modules')))('contracts.gen.ts is up to date', () => {
  it('equals what `npm run contracts` generates from the server flows', () => {
    const modules = import.meta.glob('../../../server/src/flows/**/*.ts', { eager: true });
    const byId = Object.fromEntries(Object.entries(modules).map(([key, mod]) => [key.replace(/^.*\/server\/src\/flows\//, '').replace(/\.ts$/, ''), mod]));

    expect(Object.keys(byId)).toContain('booking/create_booking');
    expect(fs.readFileSync(CONTRACTS_FILE, 'utf8')).toBe(renderContracts(collectContracts(byId)));
  });
});
