/**
 * The UI ratchet. Scans client/src with tests/support/uiCheck.ts and compares the result with
 * tests/architecture.baseline.json. The baseline can only go down:
 *   • a violation that is not in the baseline fails the test (new debt)
 *   • a baselined violation that was fixed fails the test too, until its entry is lowered or
 *     removed (so the fix is locked in)
 *
 * The negative fixtures below prove each rule fires. The rules and the layer table live in
 * scripts/uiLayers.mjs, which also generates the ESLint boundaries (eslint.config.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYERS, eslintLayerConfigs, layerOf, matchesPattern } from '../scripts/uiLayers.mjs';
import baselineFile from './architecture.baseline.json';
import { checkUi, compareWithBaseline, countViolations, type Baseline, type Violation } from './support/uiCheck';

const SRC = path.resolve(__dirname, '../src');

interface BaselineEntry { rule: string; file: string; count: number; reason: string }
const entries = baselineFile.entries as BaselineEntry[];

function readTree(dir: string, base = dir): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) Object.assign(out, readTree(full, base));
    else if (/\.tsx?$/.test(entry.name)) out[path.relative(base, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
  }
  return out;
}

const toBaseline = (list: BaselineEntry[]): Baseline => {
  const baseline: Baseline = {};
  for (const entry of list) (baseline[entry.rule] ??= {})[entry.file] = entry.count;
  return baseline;
};

const format = (vs: Violation[]) => vs.map((v) => `  ${v.rule} ${v.file}:${v.line} ${v.message}`).join('\n');
const rulesOf = (files: Record<string, string>) => checkUi(files).violations.map((v) => v.rule);

describe('UI ratchet: client/src', () => {
  const files = readTree(SRC);
  const { violations, warnings } = checkUi(files);

  it('scans the real tree', () => {
    expect(Object.keys(files).length).toBeGreaterThan(100);
    for (const layer of ['atoms', 'molecules', 'organisms', 'templates', 'pages', 'stories', 'flows', 'actions', 'lib']) {
      expect(Object.keys(files).some((file) => layerOf(file)?.name === layer), layer).toBe(true);
    }
  });

  it('has no violation that is not in the baseline', () => {
    const { added } = compareWithBaseline(violations, toBaseline(entries));
    if (added.length) {
      throw new Error(`New UI architecture violations (fix them; do not add them to the baseline):\n${added.map((a) => format(a.details)).join('\n')}`);
    }
  });

  it('has no baseline entry that is already fixed (lower or remove it, so the fix stays)', () => {
    const { fixed } = compareWithBaseline(violations, toBaseline(entries));
    if (fixed.length) {
      throw new Error(`Fixed, but still in tests/architecture.baseline.json:\n${fixed.map((f) => `  ${f.rule} ${f.file}: baseline ${f.allowed}, found ${f.found}`).join('\n')}`);
    }
  });

  it('justifies every baseline entry, once', () => {
    const keys = entries.map((entry) => `${entry.rule} ${entry.file}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of entries) {
      expect(entry.rule, JSON.stringify(entry)).toMatch(/^UIF?-\d{3}$/);
      expect(entry.count, JSON.stringify(entry)).toBeGreaterThan(0);
      expect(entry.reason?.trim().length ?? 0, `${entry.rule} ${entry.file} needs a reason`).toBeGreaterThan(20);
    }
  });

  it('reports dom triggers without an emitter (UI-006) as warnings, without failing', () => {
    if (warnings.length) console.warn(`UI-006 warnings:\n${format(warnings)}`);
    expect(warnings.every((w) => w.rule === 'UI-006')).toBe(true);
  });

  it('every event a flow listens to is emitted somewhere in src/', () => {
    // Today all five have an emitter; if one becomes external, document it in the flow (see UI-006).
    expect(warnings).toEqual([]);
  });

  it('detects an injected violation in a copy of the real tree', () => {
    const copy = { ...files };
    copy['components/atoms/button.tsx'] += "\nimport { store } from '@/store';\nexport const leak = store;\n";
    copy['components/molecules/NoteCard.tsx'] += "\nexport const paint = { color: '#ff0000' };\n";
    delete copy['components/organisms/booking/BookingForm.stories.tsx'];
    copy['actions/booking/forgetJob.ts'] += '\nexport const where = window.location.href;\n';
    copy['components/organisms/booking/BookingList.tsx'] = copy['components/organisms/booking/BookingList.tsx']!.replace("emit('booking.confirm'", "emit('booking.confrim'");
    expect(copy['components/organisms/booking/BookingList.tsx']).toContain('booking.confrim');

    const found = checkUi(copy).violations;
    // The typo also leaves `booking.confirm` without an emitter: that one is only a warning.
    expect(checkUi(copy).warnings.map((w) => w.message)).toEqual([expect.stringContaining('"booking.confirm"')]);
    expect(countViolations(found)).toEqual({
      'UI-003': { 'components/atoms/button.tsx': 1 },
      'UI-005': { 'components/organisms/booking/BookingList.tsx': 1 },
      'UI-007': { 'components/molecules/NoteCard.tsx': 1 },
      'UI-008': { 'components/organisms/booking/BookingForm.tsx': 1 },
      'UIF-001': { 'actions/booking/forgetJob.ts': 1 },
    });
  });
});

// ------------------------------------------------------------------ fixtures

const flow = (event: string, header = '') => `/**\n * FLOW MAP\n${header} */\nexport const triggers = [{ type: 'dom', event: '${event}', concurrency: 'drop' }];\nexport default [function step(data: object) { return data; }];\n`;
const story = "export default { title: 'X' };\nexport const Default = {};\n";

describe('UI-001: imports only point down the layers', () => {
  it('flags an upward import at every level', () => {
    expect(rulesOf({ 'components/atoms/a.tsx': "import { M } from '@/components/molecules/M';\nexport const a = M;", 'components/atoms/a.stories.tsx': story })).toEqual(['UI-001']);
    expect(rulesOf({ 'components/molecules/M.tsx': "import { O } from '@/components/organisms/x/O';\nexport const m = O;", 'components/molecules/M.stories.tsx': story })).toEqual(['UI-001']);
    expect(rulesOf({ 'components/organisms/x/O.tsx': "import { T } from '@/components/templates/T';\nexport const o = T;", 'components/organisms/x/O.stories.tsx': story })).toEqual(['UI-001']);
    expect(rulesOf({ 'components/templates/T.tsx': "import P from '@/pages/P';\nexport const t = P;" })).toEqual(['UI-001']);
  });

  it('allows downward and same-layer imports, and `import type` from anywhere', () => {
    expect(rulesOf({
      'pages/P.tsx': "import { T } from '@/components/templates/T';\nimport { FlowScope } from '@/triggers/FlowScope';\nexport default function P() { return [T, FlowScope]; }",
      'components/templates/T.tsx': "import { O } from '@/components/organisms/x/O';\nimport { Other } from '@/components/templates/Other';\nimport { Outlet } from 'react-router-dom';\nexport const T = [O, Other, Outlet];",
      'components/atoms/a.tsx': "import type { RootState } from '@/store';\nimport { type Ports } from '@/infra/unsafe';\nexport type A = RootState | Ports;",
      'components/atoms/a.stories.tsx': story,
    })).toEqual([]);
  });

  it('keeps hooks, infra, store, flows, actions and lib free of components and pages', () => {
    for (const dir of ['hooks', 'infra', 'store', 'flows/x', 'actions/x', 'lib', 'events', 'triggers']) {
      expect(rulesOf({ [`${dir}/f.ts`]: "import { Button } from '@/components/atoms/button';\nexport const b = Button;" }), dir).toEqual(['UI-001']);
    }
  });

  it('keeps flows code to its own imports: actions import lib and slices only, lib imports nothing with side effects', () => {
    expect(rulesOf({ 'actions/x/a.ts': "import { api } from '@/infra/apiClient';\nexport const a = api;" })).toEqual(['UI-001']);
    expect(rulesOf({ 'actions/x/a.ts': "import { store } from '@/store';\nexport const a = store;" })).toEqual(['UI-001']);
    expect(rulesOf({ 'actions/x/a.ts': "import { other } from '@/actions/x/other';\nexport const a = other;" })).toEqual(['UI-001']);
    expect(rulesOf({ 'actions/x/a.ts': "import { pendingAdded } from '@/store/slices/bookingUiSlice';\nimport { localDate } from '@/lib/booking';\nexport const a = [pendingAdded, localDate];" })).toEqual([]);
    expect(rulesOf({ 'lib/x.ts': "import { readStorage } from '@/infra/appStorage';\nexport const a = readStorage;" })).toEqual(['UI-001']);
    expect(rulesOf({ 'flows/x/f.ts': `import other from '@/flows/x/other';\n${flow('a.b')}export const o = other;`, 'hooks/h.ts': "emit('a.b', {});" })).toEqual(['UI-001']);
  });
});

describe('UI-002: no CustomEvent or dispatchEvent in atoms, molecules, templates', () => {
  const raw = "export function X(el: Element) { el.dispatchEvent(new CustomEvent('x')); }";

  it('flags both in the three layers', () => {
    expect(rulesOf({ 'components/atoms/a.tsx': raw, 'components/atoms/a.stories.tsx': story })).toEqual(['UI-002', 'UI-002']);
    expect(rulesOf({ 'components/molecules/M.tsx': raw, 'components/molecules/M.stories.tsx': story })).toEqual(['UI-002', 'UI-002']);
    expect(rulesOf({ 'components/templates/T.tsx': raw })).toEqual(['UI-002', 'UI-002']);
  });

  it('flags the event hooks there too, and allows them in organisms', () => {
    const emitter = "import { useEmit } from '@/hooks/useEmit';\nexport const x = useEmit;";
    expect(rulesOf({ 'components/molecules/M.tsx': emitter, 'components/molecules/M.stories.tsx': story })).toEqual(['UI-002']);
    expect(rulesOf({ 'components/templates/T.tsx': emitter })).toEqual(['UI-002']);
    expect(rulesOf({ 'components/organisms/x/O.tsx': emitter, 'components/organisms/x/O.stories.tsx': story })).toEqual([]);
  });
});

describe('UI-003: no store, query or infra imports in atoms and molecules', () => {
  it.each(['@/store', '@/store/hooks', 'react-redux', '@tanstack/react-query', '@/hooks/useNotes', '@/contexts/authContext', '@/lib/queryKeys'])('flags %s', (spec) => {
    const text = `import * as x from '${spec}';\nexport const y = x;`;
    expect(rulesOf({ 'components/atoms/a.tsx': text, 'components/atoms/a.stories.tsx': story })).toEqual(['UI-003']);
    expect(rulesOf({ 'components/molecules/M.tsx': text, 'components/molecules/M.stories.tsx': story })).toEqual(['UI-003']);
  });

  it('templates: no store, no navigation (an Outlet is layout)', () => {
    expect(rulesOf({ 'components/templates/T.tsx': "import { useAppSelector } from '@/store/hooks';\nexport const t = useAppSelector;" })).toEqual(['UI-003']);
    expect(rulesOf({ 'components/templates/T.tsx': "import { useNavigate } from 'react-router-dom';\nexport const t = useNavigate;" })).toEqual(['UI-003']);
    expect(rulesOf({ 'components/templates/T.tsx': "import { Outlet } from 'react-router-dom';\nexport const t = Outlet;" })).toEqual([]);
  });
});

describe('UI-004: no fetch, apiClient, infra/* or server.call in any component', () => {
  const cases: Array<[string, string]> = [
    ['fetch', "export const load = () => fetch('/api/notes');"],
    ['EventSource', "export const load = () => new EventSource('/api/jobs/1/events');"],
    ['apiClient', "import { api } from '@/infra/apiClient';\nexport const load = () => api.get('notes');"],
    ['infra/*', "import { buildPorts } from '@/infra/ports';\nexport const p = buildPorts;"],
    ['server.call', "export const run = (unsafe: any) => unsafe.server.call('booking/create_booking', {});"],
    ['running a flow', "import { Flows } from '@codeinkit/flows/core';\nexport const f = Flows;"],
    ['a flow file', "import submit from '@/flows/booking/submit_booking';\nexport const f = submit;"],
  ];

  it.each(cases)('flags %s in organisms and pages', (_name, text) => {
    expect(rulesOf({ 'components/organisms/x/O.tsx': text, 'components/organisms/x/O.stories.tsx': story })).toEqual(['UI-004']);
    expect(rulesOf({ 'pages/P.tsx': text })).toEqual(['UI-004']);
  });

  it('pages may scope flows with FlowScope, but not reach the trigger itself', () => {
    expect(rulesOf({ 'pages/P.tsx': "import { FlowScope } from '@/triggers/FlowScope';\nexport default FlowScope;" })).toEqual([]);
    expect(rulesOf({ 'pages/P.tsx': "import { scopeFlows } from '@/triggers/dom';\nexport default scopeFlows;" })).toEqual(['UI-004']);
  });

  it('stories never import infra: the fakes live in @/storybook', () => {
    expect(rulesOf({ 'components/atoms/a.stories.tsx': "import { api } from '@/infra/apiClient';\nexport default { title: String(api) };" })).toEqual(['UI-004']);
    expect(rulesOf({ 'components/atoms/a.stories.tsx': "import { PENDING } from '@/storybook/fakeApi';\nimport { pendingAdded } from '@/store/slices/bookingUiSlice';\nexport default { title: String(PENDING) + pendingAdded };" })).toEqual([]);
  });

  it('a local variable named fetch is not the global', () => {
    expect(rulesOf({ 'pages/P.tsx': 'export default function P({ fetch }: { fetch: () => void }) { fetch(); return null; }' })).toEqual([]);
  });
});

describe('UI-005 / UI-006: events and flows match', () => {
  const organism = (event: string) => ({
    'components/organisms/x/O.tsx': `export function O({ emit }: { emit: (n: string, d: object) => void }) { emit('${event}', {}); return null; }`,
    'components/organisms/x/O.stories.tsx': story,
  });

  it('UI-005: an emitted event without a dom-trigger flow is an error', () => {
    const report = checkUi({ ...organism('booking.sumbit'), 'flows/booking/submit.ts': flow('booking.submit') });
    expect(report.violations).toMatchObject([{ rule: 'UI-005', file: 'components/organisms/x/O.tsx', message: expect.stringContaining('flows:booking.sumbit') }]);
  });

  it('UI-005: sees every way to emit (useEmit, the emitter, the dom port, a raw CustomEvent)', () => {
    const report = checkUi({
      'main.tsx': "emitOnDocument('app.start', {});",
      'actions/x/announce.ts': "export function announce(d: object, unsafe: any) { unsafe.dom.emit('thing.done', {}); return d; }",
      'hooks/useThing.ts': "import { emit } from '@/events/emitter';\nexport const go = (el: Element) => emit(el, 'thing.go', {});",
      'providers/P.tsx': "document.dispatchEvent(new CustomEvent('flows:thing.raw'));",
    });
    expect(report.violations.map((v) => `${v.rule} ${v.file}`)).toEqual(['UI-005 actions/x/announce.ts', 'UI-005 hooks/useThing.ts', 'UI-005 main.tsx', 'UI-005 providers/P.tsx']);
  });

  it('UI-005: an event name that is not a literal cannot be checked', () => {
    expect(rulesOf({ 'components/organisms/x/O.tsx': 'export const O = (emit: any, name: string) => emit(name, {});', 'components/organisms/x/O.stories.tsx': story })).toEqual(['UI-005']);
  });

  it('UI-006: a dom trigger without an emitter is a warning, not a violation', () => {
    const report = checkUi({ 'flows/push/received.ts': flow('push.received') });
    expect(report.violations).toEqual([]);
    expect(report.warnings).toMatchObject([{ rule: 'UI-006', file: 'flows/push/received.ts', message: expect.stringContaining('push.received') }]);
  });

  it('UI-006: an emitter, or a documented external source, settles it', () => {
    expect(checkUi({ ...organism('booking.submit'), 'flows/booking/submit.ts': flow('booking.submit') })).toEqual({ violations: [], warnings: [] });
    expect(checkUi({ 'flows/push/received.ts': flow('push.received', ' * EXTERNAL: push.received  the native push plugin (capacitor)\n') })).toEqual({ violations: [], warnings: [] });
  });
});

describe('UI-007: no hex colours or inline style in components', () => {
  it.each([
    ['inline style', 'export const X = () => <div style={{ margin: 4 }} />;'],
    ['a hex colour in a class', 'export const X = () => <div className="bg-[#1e1b2e]" />;'],
    ['a short hex colour', "export const colour = '#fff';"],
    ['an rgb() colour', 'export const X = () => <div className={`text-[rgb(0,0,0)]`} />;'],
  ])('flags %s', (_name, text) => {
    expect(rulesOf({ 'components/molecules/M.tsx': text, 'components/molecules/M.stories.tsx': story })).toEqual(['UI-007']);
    expect(rulesOf({ 'pages/P.tsx': text })).toEqual(['UI-007']);
    expect(rulesOf({ 'components/atoms/a.stories.tsx': text })).toEqual(['UI-007']);
  });

  it('allows token classes, ids and anchors', () => {
    expect(rulesOf({ 'pages/P.tsx': 'export const X = () => <a href="#top" id="main" className="bg-primary text-norn-gold-text">#1 in the list</a>;' })).toEqual([]);
  });
});

describe('UI-008: every atom, molecule and organism has a story', () => {
  it('flags a component without one, in the three layers only', () => {
    const component = 'export const X = () => null;';
    expect(rulesOf({ 'components/atoms/a.tsx': component })).toEqual(['UI-008']);
    expect(rulesOf({ 'components/molecules/M.tsx': component })).toEqual(['UI-008']);
    expect(rulesOf({ 'components/organisms/x/O.tsx': component })).toEqual(['UI-008']);
    expect(rulesOf({ 'components/templates/T.tsx': component, 'pages/P.tsx': component })).toEqual([]);
    expect(rulesOf({ 'components/atoms/a.tsx': component, 'components/atoms/a.stories.tsx': story })).toEqual([]);
  });
});

describe('UIF-001: flows code is browser-free', () => {
  it.each(['document', 'window', 'localStorage', 'sessionStorage', 'navigator', 'fetch'])('flags %s in actions, lib and flows', (name) => {
    const text = `export const x = typeof ${name};`;
    expect(rulesOf({ 'actions/x/a.ts': text })).toEqual(['UIF-001']);
    expect(rulesOf({ 'lib/x.ts': text })).toEqual(['UIF-001']);
  });

  it('flags React, and leaves ports and comments alone', () => {
    expect(rulesOf({ 'lib/x.ts': "import { useState } from 'react';\nexport const x = useState;" })).toEqual(['UIF-001']);
    expect(rulesOf({ 'actions/x/a.ts': "import { useSelector } from 'react-redux';\nexport const x = useSelector;" })).toEqual(['UIF-001']);
    expect(rulesOf({ 'actions/x/a.ts': '// reads window.location through the port, never fetch\nexport function a(d: object, unsafe: any) { unsafe.storage.get("k"); unsafe.nav.go("/"); return { ...d, document: 1 }; }' })).toEqual([]);
  });

  it('infra is where the browser lives', () => {
    expect(rulesOf({ 'infra/x.ts': 'export const x = () => window.localStorage.getItem("k") ?? fetch("/api");' })).toEqual([]);
  });
});

describe('the ratchet', () => {
  const v = (rule: string, file: string): Violation => ({ rule, file, line: 1, message: 'm' });

  it('passes when the violations equal the baseline', () => {
    expect(compareWithBaseline([v('UI-007', 'a.tsx'), v('UI-007', 'a.tsx')], { 'UI-007': { 'a.tsx': 2 } })).toEqual({ added: [], fixed: [] });
    expect(compareWithBaseline([], {})).toEqual({ added: [], fixed: [] });
  });

  it('a new violation is `added`: in a new file, of a new rule, or one more in a baselined file', () => {
    const baseline = { 'UI-007': { 'a.tsx': 1 } };
    expect(compareWithBaseline([v('UI-007', 'a.tsx'), v('UI-007', 'b.tsx')], baseline).added).toMatchObject([{ rule: 'UI-007', file: 'b.tsx', allowed: 0, found: 1 }]);
    expect(compareWithBaseline([v('UI-007', 'a.tsx'), v('UI-004', 'a.tsx')], baseline).added).toMatchObject([{ rule: 'UI-004', file: 'a.tsx' }]);
    expect(compareWithBaseline([v('UI-007', 'a.tsx'), v('UI-007', 'a.tsx')], baseline).added).toMatchObject([{ allowed: 1, found: 2 }]);
  });

  it('a fixed violation is `fixed` until the baseline is lowered: the number can only go down', () => {
    const baseline = { 'UI-007': { 'a.tsx': 2 }, 'UI-008': { 'b.tsx': 1 } };
    expect(compareWithBaseline([v('UI-007', 'a.tsx')], baseline)).toEqual({
      added: [],
      fixed: [{ rule: 'UI-007', file: 'a.tsx', allowed: 2, found: 1 }, { rule: 'UI-008', file: 'b.tsx', allowed: 1, found: 0 }],
    });
  });
});

describe('ESLint boundaries come from the same table', () => {
  it('has one config per layer, with the same denied imports', () => {
    const configs = eslintLayerConfigs();
    expect(configs.map((c: { name: string }) => c.name)).toEqual(LAYERS.map((l: { name: string }) => `layers/${l.name}`));
    for (const [i, layer] of LAYERS.entries()) {
      const [level, options] = configs[i].rules['@typescript-eslint/no-restricted-imports'];
      expect(level).toBe('error');
      expect(options.patterns.flatMap((p: { group: string[] }) => p.group).sort()).toEqual(layer.imports.flatMap((e: { patterns: string[] }) => e.patterns).sort());
      expect(options.patterns.every((p: { allowTypeImports: boolean }) => p.allowTypeImports)).toBe(true);
    }
  });

  it('matches import patterns the way the table documents', () => {
    expect(matchesPattern('@/infra/apiClient', '@/infra/**')).toBe(true);
    expect(matchesPattern('@/infrastructure', '@/infra/**')).toBe(false);
    expect(matchesPattern('@codeinkit/flows/core', '@codeinkit/flows')).toBe(true);
    expect(matchesPattern('@codeinkit/flows-hoa', '@codeinkit/flows')).toBe(false);
    expect(matchesPattern('@/store/slices/x', '@/store')).toBe(true);
  });
});
