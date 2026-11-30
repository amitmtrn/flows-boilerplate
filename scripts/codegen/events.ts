/**
 * Generates client/src/events/events.gen.ts from the client's UI flows.
 *
 * Every `{ type: 'dom', event }` trigger of a file under client/src/flows becomes one entry of
 * `UiEvents`, typed by that flow's `input` zod export (`unknown` when it has none), plus the
 * matching `flows:<event>` entry of the global `DocumentEventMap`. `useEmit`, the dom port and
 * `document.addEventListener('flows:…')` are typed by that file.
 *
 * Run (from client/):   npm run events          write the file
 *                       npm run events:check    exit 1 when the file on disk is stale (CI)
 *
 * It runs with tsx inside the client (cwd = client/), because it imports the flow files. Flow
 * files value-import only actions, lib and npm packages: no browser global is touched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { zodToTs } from './zodToTs';

export interface UiEvent {
  event: string;
  /** TypeScript type of the detail */
  detail: string;
  flowIds: string[];
}

export const CLIENT_FLOWS_DIR = path.resolve(__dirname, '../../client/src/flows');
export const EVENTS_FILE = path.resolve(__dirname, '../../client/src/events/events.gen.ts');
export const EVENT_PREFIX = 'flows:';

const HEADER = [
  '// GENERATED FILE - DO NOT EDIT.',
  '// Source: the dom `triggers` and `input` exports of client/src/flows/**.',
  '// Regenerate with `npm run events`; `npm run events:check` fails when this file is stale.',
].join('\n');

/**
 * `{ 'booking/submit_booking': <module> }` from an eager glob (`import.meta.glob`, keys like
 * `/src/flows/booking/submit_booking.ts`) or from any map of path → module.
 */
export function byFlowId(modules: Record<string, any>, base = 'flows/'): Record<string, any> {
  return Object.fromEntries(Object.entries(modules).map(([key, mod]) => {
    const normalized = key.split(path.sep).join('/');
    const at = normalized.lastIndexOf(base);
    return [(at === -1 ? normalized : normalized.slice(at + base.length)).replace(/\.[^./]+$/, ''), mod];
  }));
}

/** One entry per event name, sorted. Flows that share an event must agree on the detail type. */
export function collectEvents(modules: Record<string, any>): UiEvent[] {
  const events = new Map<string, UiEvent>();

  for (const flowId of Object.keys(modules).sort()) {
    const mod = modules[flowId];
    const triggers = (Array.isArray(mod?.triggers) ? mod.triggers : []).filter((t: any) => t?.type === 'dom');
    if (triggers.length === 0) continue;
    const detail = mod.input ? zodToTs(mod.input, 'input', '  ') : 'unknown';

    for (const trigger of triggers) {
      const known = events.get(trigger.event);
      if (known && known.detail !== detail) {
        throw new Error(`event "${trigger.event}": flows ${known.flowIds.join(', ')} and ${flowId} declare different input schemas`);
      }
      if (known) known.flowIds.push(flowId);
      else events.set(trigger.event, { event: trigger.event, detail, flowIds: [flowId] });
    }
  }

  return [...events.values()].sort((a, b) => a.event.localeCompare(b.event));
}

export function renderEvents(events: UiEvent[]): string {
  return [
    HEADER,
    '',
    '/**',
    ' * Every UI event a flow listens to: name (without the `flows:` prefix) → detail.',
    ' * A type alias, not an interface: dom-trigger\'s `createEmitter<M extends Record<string, unknown>>` needs the implicit index signature.',
    ' */',
    'export type UiEvents = {',
    ...events.map((e) => `  /** ${e.flowIds.join(', ')} */\n  '${e.event}': ${e.detail};`),
    '};',
    '',
    'export type UiEventName = keyof UiEvents;',
    '',
    '/** Which flows run for an event. */',
    'export const uiEventFlows: { readonly [K in UiEventName]: readonly string[] } = {',
    ...events.map((e) => `  '${e.event}': [${e.flowIds.map((id) => `'${id}'`).join(', ')}],`),
    '};',
    '',
    '// Types `document.addEventListener(\'flows:booking.created\', (e) => e.detail.id)`.',
    'declare global {',
    '  interface DocumentEventMap {',
    ...events.map((e) => `    '${EVENT_PREFIX}${e.event}': CustomEvent<UiEvents['${e.event}']>;`),
    '  }',
    '}',
    '',
  ].join('\n');
}

export function generateEvents(modules: Record<string, any>): string {
  return renderEvents(collectEvents(byFlowId(modules)));
}

/** Imports every flow file under `dir`. Only for the CLI: tests pass an eager glob instead. */
async function loadFlowModules(dir: string): Promise<Record<string, any>> {
  const modules: Record<string, any> = {};
  const walk = async (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.ts$/.test(entry.name) && !/\.(d|test)\.ts$/.test(entry.name)) modules[full] = await import(pathToFileURL(full).href);
    }
  };
  await walk(dir);
  return modules;
}

async function main() {
  const generated = generateEvents(await loadFlowModules(CLIENT_FLOWS_DIR));
  const relative = path.relative(path.resolve(__dirname, '../..'), EVENTS_FILE);

  if (process.argv.includes('--check')) {
    if (!fs.existsSync(EVENTS_FILE) || fs.readFileSync(EVENTS_FILE, 'utf8') !== generated) {
      console.error(`✖ ${relative} is stale. Run \`npm run events\` (in client/) and commit the result.`);
      process.exit(1);
    }
    console.log(`✔ ${relative} is up to date`);
    return;
  }

  fs.mkdirSync(path.dirname(EVENTS_FILE), { recursive: true });
  fs.writeFileSync(EVENTS_FILE, generated);
  console.log(`✔ wrote ${relative}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
