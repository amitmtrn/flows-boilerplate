/**
 * Event contract: the event NAME is the only thing components and flows share, so check it.
 *   • every event emitted anywhere in src/ has a flow with a dom trigger for it
 *   • a sample detail of every event passes that flow's `input` schema
 *   • events.gen.ts is up to date (the offline twin of `npm run events:check`)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EVENT_NAME_RE } from '@codeinkit/dom-trigger';
import { uiEventFlows, type UiEvents } from '@/events/events.gen';
import { EVENTS_FILE, byFlowId, collectEvents, generateEvents, renderEvents } from '../../../scripts/codegen/events';
import { flowModules } from '../support/runtime';

const SRC = path.resolve(__dirname, '../../src');

interface FlowModule { triggers?: Array<{ type: string; event: string; concurrency?: string }>; input?: { safeParse(v: unknown): { success: boolean } } }
const flows = byFlowId(flowModules) as Record<string, FlowModule>;

/** One valid detail per event, as a component (commands) or a flow (facts) sends it. */
const SAMPLES: { [K in keyof UiEvents]: UiEvents[K] } = {
  'app.boot': {},
  'booking.submit': { date: '2030-01-15', guests: 2, note: 'window seat' },
  'booking.confirm': { id: 'b1' },
  'booking.created': { id: 'b1' },
  'booking.confirmed': { id: 'b1' },
};

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.gen.ts') ? [full] : [];
  });
}

/** `emit('a.b', …)`, `unsafe.dom.emit('a.b', …)`, `emitOnDocument('a.b', …)` in the source. */
function emittedEvents(): Array<{ event: string; file: string }> {
  return sourceFiles(SRC).flatMap((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return [...text.matchAll(/\bemit(?:OnDocument)?\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => ({ event: m[1]!, file: path.relative(SRC, file) }));
  });
}

describe('event contract', () => {
  const emitted = emittedEvents();

  it('finds the emits of the booking example', () => {
    expect([...new Set(emitted.map((e) => e.event))].sort()).toEqual(['app.boot', 'booking.confirm', 'booking.confirmed', 'booking.created', 'booking.submit']);
    expect(emitted.find((e) => e.event === 'booking.submit')!.file).toBe('components/organisms/booking/BookingForm.tsx');
  });

  it('every emitted event has a flow with a dom trigger for it', () => {
    const orphans = emitted.filter(({ event }) => !(event in uiEventFlows));
    expect(orphans).toEqual([]);
  });

  it('every event has a sample detail, and it passes the input schema of each flow that listens', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(uiEventFlows).sort());
    for (const [event, flowIds] of Object.entries(uiEventFlows)) {
      for (const flowId of flowIds) {
        const schema = flows[flowId]!.input;
        expect(schema, `${flowId} exports an input schema`).toBeDefined();
        expect(schema!.safeParse(SAMPLES[event as keyof UiEvents]).success, `${event} sample → ${flowId}`).toBe(true);
        expect(schema!.safeParse('not a detail').success, `${flowId} rejects a non-object`).toBe(false);
      }
    }
  });

  it('names are lowercase dotted domain.verb, and every dom trigger sets its concurrency explicitly', () => {
    for (const [flowId, mod] of Object.entries(flows)) {
      for (const trigger of mod.triggers ?? []) {
        expect(EVENT_NAME_RE.test(trigger.event), `${flowId}: ${trigger.event}`).toBe(true);
        expect(['drop', 'latest', 'queue', 'parallel'], `${flowId}: ${trigger.event} sets concurrency`).toContain(trigger.concurrency);
      }
    }
  });

  it('commands are dropped while running, reactions to facts take the latest', () => {
    const concurrency = Object.fromEntries(Object.values(flows).flatMap((m) => (m.triggers ?? []).map((t) => [t.event, t.concurrency])));
    expect(concurrency).toEqual({
      'app.boot': 'drop', 'booking.submit': 'drop', 'booking.confirm': 'drop', 'booking.created': 'latest', 'booking.confirmed': 'latest',
    });
  });
});

describe('events codegen', () => {
  it('src/events/events.gen.ts is up to date (run `npm run events`)', () => {
    expect(fs.readFileSync(EVENTS_FILE, 'utf8')).toBe(generateEvents(flowModules));
  });

  it('is deterministic, with the do-not-edit header, UiEvents and the DocumentEventMap augmentation', () => {
    const text = generateEvents(flowModules);
    expect(generateEvents(flowModules)).toBe(text);
    expect(text.startsWith('// GENERATED FILE - DO NOT EDIT.')).toBe(true);
    expect(text).toContain('export interface UiEvents {');
    expect(text).toContain('interface DocumentEventMap extends DomEventMap<UiEvents> {}');
    // The augmentation is real: `flows:booking.submit` is a typed document event.
    const typed: DocumentEventMap['flows:booking.submit']['detail']['guests'] = 2;
    expect(typed).toBe(2);
  });

  it('a new trigger makes the file on disk stale', () => {
    const more = { ...flows, 'search/query': { triggers: [{ type: 'dom', event: 'search.query', concurrency: 'latest' }] } };
    const text = renderEvents(collectEvents(more));
    expect(text).not.toBe(fs.readFileSync(EVENTS_FILE, 'utf8'));
    expect(text).toContain("'search.query': unknown;");
  });

  it('refuses two flows that give one event different detail types', () => {
    const a = { triggers: [{ type: 'dom', event: 'x.y' }], input: flows['booking/confirm_booking']!.input };
    const b = { triggers: [{ type: 'dom', event: 'x.y' }], input: flows['booking/submit_booking']!.input };
    expect(() => collectEvents({ 'a/one': a, 'b/two': b })).toThrow(/different input schemas/);
    expect(collectEvents({ 'a/one': a, 'b/two': a })[0]!.flowIds).toEqual(['a/one', 'b/two']);
  });
});
