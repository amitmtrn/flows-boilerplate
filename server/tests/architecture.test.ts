/**
 * Architecture self-scan. Walks server/src and fails when the layering rules drift.
 * The checker itself is tests/support/archCheck.ts; the negative fixtures below prove each rule fires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ALLOWED_LIB_PACKAGES, bareStarAliases, checkArchitecture, Violation } from './support/archCheck';

const SERVER = path.resolve(__dirname, '..');
const SRC = path.join(SERVER, 'src');

function readTree(dir: string, base = dir): Record<string, string> {
    const out: Record<string, string> = {};
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) Object.assign(out, readTree(full, base));
        else if (entry.name.endsWith('.ts')) out[path.relative(base, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
    }
    return out;
}

const format = (vs: Violation[]) => vs.map((v) => `${v.rule} ${v.file}:${v.line} ${v.message}`).join('\n');
const rulesOf = (files: Record<string, string>) => checkArchitecture(files).map((v) => v.rule);

/** A minimal, valid flow that uses `actions/x/doThing.ts#doThing`, so the action is not an orphan. */
const useDoThing = {
    'flows/x/run.ts': [
        '/**', ' * ACTIONS:', ' *   • doThing   does it', ' */',
        "import { doThing } from '@actions/x/doThing';",
        'export default [doThing];',
    ].join('\n'),
};
const action = (body: string) => ({ ...useDoThing, 'actions/x/doThing.ts': `${body}\nexport async function doThing(data: object) { return data; }\n` });

describe('architecture of server/src', () => {
    it('has no violations in the real source tree', () => {
        const files = readTree(SRC);
        expect(Object.keys(files).length).toBeGreaterThan(10);
        const violations = checkArchitecture(files);
        if (violations.length) throw new Error(`Architecture violations:\n${format(violations)}`);
        expect(violations).toEqual([]);
    });

    it('detects an injected violation in a copy of the real tree', () => {
        const files = readTree(SRC);
        files['actions/ip/getIP.ts'] += "\nimport { readFileSync } from 'node:fs';\nexport const t = readFileSync;\n";
        files['lib/roles.ts'] += '\nexport const stamp = Date.now();\n';
        expect(rulesOf(files)).toEqual(expect.arrayContaining(['ARCH-001', 'ARCH-002']));
    });

    it('has no bare "*" alias in any tsconfig', () => {
        for (const name of ['tsconfig.json', 'tsconfig.clean.json', 'tests/tsconfig.json']) {
            const p = path.join(SERVER, name);
            if (fs.existsSync(p)) expect({ name, bare: bareStarAliases(fs.readFileSync(p, 'utf8')) }).toEqual({ name, bare: [] });
        }
        expect(bareStarAliases('{ // c\n "compilerOptions": { "paths": { "*": ["node_modules/*"] } } }')).toEqual(['*']);
    });

    it('keeps ARCHITECTURE.md and .cursorrules identical', () => {
        const doc = path.join(SERVER, 'ARCHITECTURE.md');
        if (!fs.existsSync(doc)) return;
        expect(fs.readFileSync(path.join(SERVER, '.cursorrules')).equals(fs.readFileSync(doc))).toBe(true);
    });
});

describe('ARCH-001 actions import only @lib/*', () => {
    it.each(["import fs from 'node:fs';", "import { x } from '@infra/ports';", "import { y } from './sibling';", "import mongoose from 'mongoose';",
        "import { z } from '@actions/other/thing';", "const m = require('fs');", "const p = import('node:path');"])('flags %s', (line) => {
        expect(rulesOf(action(line))).toContain('ARCH-001');
    });

    it('allows type imports, @lib/* and new Date(value)', () => {
        const src = action([
            "import type { Unsafe } from '@infra/unsafe';",
            "import { toNoteResponse } from '@lib/noteResponse';",
            "export type { Unsafe as U } from '@infra/unsafe';",
            'const when = (v: number) => new Date(v);', 'void toNoteResponse; void when;',
        ].join('\n'));
        expect(checkArchitecture(src)).toEqual([]);
    });

    it('allows an index.ts to import inside its own folder only', () => {
        const flow = { 'flows/x/run.ts': useDoThing['flows/x/run.ts'] };
        const idx = (imp: string) => ({ ...flow, 'actions/x/doThing/index.ts': `${imp}\nexport async function doThing(d: object) { return d; }\n` });
        expect(checkArchitecture(idx("import { h } from './h';\nvoid h;"))).toEqual([]);
        expect(rulesOf(idx("import { h } from '../y/h';"))).toContain('ARCH-001');
    });
});

describe('ARCH-002 lib is pure; actions and lib avoid hidden inputs', () => {
    const lib = (body: string) => checkArchitecture({ 'lib/a.ts': body });

    it.each([
        ['Date.now()', 'export const f = () => Date.now();'],
        ['new Date()', 'export const f = () => new Date();'],
        ['process.env', 'export const f = () => process.env.X;'],
        ['Math.random()', 'export const f = () => Math.random();'],
        ['performance.now()', 'export const f = () => performance.now();'],
        ['crypto.randomUUID()', "import crypto from 'crypto';\nexport const f = () => crypto.randomUUID();"],
        ['console.log', 'export const f = () => console.log(1);'],
        ['setTimeout', 'export const f = () => setTimeout(() => 0, 1);'],
        ['fetch', "export const f = () => fetch('x');"],
        ['module let', 'let counter = 0;\nexport const f = () => ++counter;'],
        ['mutated Map', 'const cache = new Map<string, number>();\nexport const f = () => cache.set("a", 1);'],
        ['mutated array', 'const items: number[] = [];\nexport const f = () => items.push(1);'],
        ['mutated object', 'const o: Record<string, number> = {};\nexport const f = () => { o.k = 1; };'],
    ])('flags %s in lib', (_n, src) => {
        expect(lib(src).map((v) => v.rule)).toContain('ARCH-002');
    });

    it('flags the same constructs in actions', () => {
        expect(rulesOf(action('export const t = () => Date.now();'))).toContain('ARCH-002');
    });

    it('lets lib import @lib, relative lib files and the allow-listed package, but not other packages', () => {
        expect(ALLOWED_LIB_PACKAGES).toEqual(['@codeinkit/http-trigger/dist']);
        const ok = checkArchitecture({
            'lib/a.ts': "import { b } from './b';\nimport { c } from '@lib/c';\nexport { HttpError } from '@codeinkit/http-trigger/dist';\nexport const a = b + c;",
            'lib/b.ts': 'export const b = 1;', 'lib/c.ts': 'export const c = 1;',
        });
        expect(ok).toEqual([]);
        expect(lib("import _ from 'lodash';\nexport const x = _;").map((v) => v.rule)).toContain('ARCH-002');
    });

    it('allows constants and unmutated containers in lib', () => {
        expect(lib("export const ROLES: readonly string[] = ['a'];\nconst seen = new Set<string>();\nexport const has = (s: string) => seen.has(s);")).toEqual([]);
    });
});

describe('ARCH-003 flows compose actions', () => {
    const flow = (imp: string) => checkArchitecture({ ...action(''), 'flows/x/run.ts': `/**\n * ACTIONS:\n *   • doThing\n */\nimport { doThing } from '@actions/x/doThing';\n${imp}\nexport default [doThing];` });

    it.each(["import { a } from '@infra/ports';", "import fs from 'node:fs';", "import mongoose from 'mongoose';", "import admin from 'firebase-admin';",
        "import w from 'winston';", "import { z } from '@actions/x';", "import { o } from './other';", 'export const e = process.env.X;'])('flags %s', (imp) => {
        const vs = imp.includes('./other') ? checkArchitecture({ ...action(''), 'flows/x/other.ts': 'export const o = 1;', 'flows/x/run.ts': `/**\n * ACTIONS:\n *   • doThing\n */\nimport { doThing } from '@actions/x/doThing';\n${imp}\nexport default [doThing];` }) : flow(imp);
        expect(vs.map((v) => v.rule)).toContain('ARCH-003');
    });

    it('allows type imports from anywhere, @lib/* and the HOA packages', () => {
        expect(flow("import type { Unsafe } from '@infra/unsafe';\nimport { withRetry } from '@codeinkit/flows-hoa';\nimport { handleJson } from '@codeinkit/http-trigger/dist';\nvoid withRetry; void handleJson;")).toEqual([]);
    });
});

describe('ARCH-004 types hold declarations only', () => {
    it('flags a const, a function and a value import; ignores global.d.ts and interfaces', () => {
        expect(rulesOf({ 'types/a.ts': 'export const X = 1;' })).toContain('ARCH-004');
        expect(rulesOf({ 'types/a.ts': 'export function f() {}' })).toContain('ARCH-004');
        expect(rulesOf({ 'types/a.ts': "import { x } from '@lib/roles';\nexport type T = typeof x;" })).toContain('ARCH-004');
        expect(checkArchitecture({ 'types/global.d.ts': 'declare const x: number;', 'types/a.ts': "import type { B } from './b';\nexport interface A { b: B }\nexport type C = A;", 'types/b.ts': 'export interface B { n: number }' })).toEqual([]);
    });
});

describe('ARCH-005 only boot, triggers and scripts value-import infra', () => {
    it('flags value imports of infra from the four inner layers, allows import type', () => {
        for (const file of ['lib/a.ts', 'types/a.ts', 'flows/x/a.ts']) {
            expect(rulesOf({ [file]: "import { buildPorts } from '@infra/ports';\nvoid buildPorts;" })).toContain('ARCH-005');
        }
        expect(rulesOf({ 'lib/a.ts': "import { b } from '../infra/ports';\nvoid b;" })).toContain('ARCH-005');
        expect(checkArchitecture({ 'lib/a.ts': "import type { Ports } from '@infra/unsafe';\nexport type P = Ports;" })).toEqual([]);
    });

    it('flags infra importing actions or flows, allows lib and types', () => {
        expect(rulesOf({ 'infra/a.ts': "import type { f } from '@actions/x/doThing';" })).toContain('ARCH-005');
        expect(rulesOf({ 'infra/a.ts': "import { r } from '../flows/x/run';" })).toContain('ARCH-005');
        expect(checkArchitecture({ 'infra/a.ts': "import { r } from '@lib/r';\nexport const a = r;", 'lib/r.ts': 'export const r = 1;' })).toEqual([]);
    });

    it('lets triggers value-import infra', () => {
        expect(checkArchitecture({ 'triggers/t.ts': "import { buildPorts } from '@infra/ports';\nexport const t = buildPorts;" })).toEqual([]);
    });
});

describe('ARCH-006 orphan actions', () => {
    it('flags an exported action no flow imports by name', () => {
        const vs = checkArchitecture({ 'actions/x/lonely.ts': 'export async function lonely() { return {}; }\nexport const arrow = async () => ({});' });
        expect(vs.filter((v) => v.rule === 'ARCH-006').map((v) => v.message)).toEqual([expect.stringContaining('"lonely"'), expect.stringContaining('"arrow"')]);
    });

    it('accepts an action used by a flow, and does not count private helpers', () => {
        expect(checkArchitecture(action('async function helper() { return 1; }\nvoid helper;'))).toEqual([]);
    });
});

describe('ARCH-007 FLOW MAP matches the flow', () => {
    const flowWith = (header: string, array: string, extra = '') => ({
        'actions/a/one.ts': 'export async function one(d: object, unsafe: { state: { account?: unknown } }) { unsafe.state.account = 1; return d; }',
        'actions/a/two.ts': 'export async function two(d: object) { return d; }',
        'flows/f/run.ts': `/**\n${header}\n */\nimport { one } from '@actions/a/one';\nimport { two } from '@actions/a/two';\nimport { withRetry } from '@codeinkit/flows-hoa';\nexport default [${array}];\n${extra}`,
    });
    const GOOD = ' * ACTIONS:\n *   • one   first\n *   • two   second\n *\n * STATE (unsafe.state):\n *   • account   written by one';

    it('passes when header, array and state agree (including a wrapped step)', () => {
        expect(checkArchitecture(flowWith(GOOD, 'withRetry(one as any, {}), two'))).toEqual([]);
    });

    it('flags a header/array mismatch in names and in order', () => {
        const vs = checkArchitecture(flowWith(GOOD, 'two, one'));
        expect(vs.map((v) => v.rule)).toContain('ARCH-007');
        expect(vs.find((v) => v.rule === 'ARCH-007')!.message).toContain('does not match');
    });

    it('flags an undeclared state write', () => {
        const vs = checkArchitecture(flowWith(' * ACTIONS:\n *   • one\n *   • two', 'one, two'));
        expect(vs.find((v) => v.rule === 'ARCH-007')!.message).toContain('unsafe.state.account');
    });

    it('flags a declared state key that nothing writes', () => {
        const vs = checkArchitecture(flowWith(`${GOOD}\n *   • note   written by nobody`, 'one, two'));
        expect(vs.find((v) => v.rule === 'ARCH-007')!.message).toContain('"note"');
    });

    it('flags a flow without an ACTIONS list', () => {
        expect(checkArchitecture(flowWith(' * no map here', 'one, two')).some((v) => v.rule === 'ARCH-007')).toBe(true);
    });
});
