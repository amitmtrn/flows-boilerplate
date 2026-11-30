// @vitest-environment jsdom
/**
 * Runs EVERY story in Vitest (jsdom, no browser): each one is rendered through Storybook's
 * portable-stories API with the project's real preview (decorators included), and its play
 * function runs with its assertions.
 *
 * Event contract: every `flows:*` event a story emits (captured by the event-capture decorator)
 * must pass the exported zod `input` schema of every flow that listens to it. So a component
 * cannot drift from the flow it talks to without this file failing.
 */
import { composeStories, setProjectAnnotations } from '@storybook/react-vite';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { uiEventFlows, type UiEventName } from '@/events/events.gen';
import { flowEventLog, resetFlowEventLog } from '@/storybook/flowEvents';
import preview from '../../.storybook/preview';

// The same swap .storybook/main.ts makes with a Vite alias: no network, no Firebase.
vi.mock('@/infra/apiClient', () => import('@/storybook/fakeApi'));

type StoryModule = Parameters<typeof composeStories>[0];
const storyFiles = import.meta.glob<StoryModule>('/src/components/**/*.stories.tsx', { eager: true });
const flowModules = import.meta.glob<{ input?: { safeParse(v: unknown): { success: boolean; error?: unknown } } }>('/src/flows/**/*.ts', { eager: true });

const inputOf = (flowId: string) => flowModules[`/src/flows/${flowId}.ts`]?.input;

/** Every event any story emitted, collected across the run for the coverage test at the end. */
const emitted: Array<{ story: string; name: UiEventName; detail: unknown }> = [];

beforeAll(() => {
  // jsdom gaps: next-themes asks for the system colour scheme, Radix measures and scrolls.
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addListener: () => undefined, removeListener: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  // Storybook only builds the play context's `userEvent` when the Clipboard API exists.
  if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => undefined, readText: async () => '' } });
});

// Before any `composeStories` call (those happen while the suites below are collected).
const project = setProjectAnnotations([preview]);
beforeAll(project.beforeAll);

const files = Object.entries(storyFiles).sort(([a], [b]) => a.localeCompare(b));

describe('stories', () => {
  it('finds the story files', () => {
    expect(files.length).toBeGreaterThanOrEqual(25);
  });

  describe.each(files)('%s', (file, module) => {
    const stories = Object.entries(composeStories(module)) as Array<[string, { run(): Promise<void>; id: string }]>;

    it.each(stories)('%s renders, its play function passes, and its events match the flows', async (name, Story) => {
      resetFlowEventLog();

      await Story.run();

      for (const event of flowEventLog) {
        emitted.push({ story: `${file} › ${name}`, name: event.name, detail: event.detail });
        const flowIds = uiEventFlows[event.name];
        expect(flowIds, `flows:${event.name} has no flow`).toBeDefined();

        for (const flowId of flowIds) {
          const input = inputOf(flowId);
          expect(input, `${flowId} exports no \`input\` schema for flows:${event.name}`).toBeDefined();
          const parsed = input!.safeParse(event.detail);
          expect(parsed.success, `flows:${event.name} ${JSON.stringify(event.detail)} does not pass the input of ${flowId}: ${JSON.stringify(parsed.error)}`).toBe(true);
        }
      }
    });
  });
});

describe('event contract coverage', () => {
  it('the commands the organisms raise are exercised by a story', () => {
    const names = new Set(emitted.map((event) => event.name));
    expect([...names].sort()).toEqual(['booking.confirm', 'booking.submit']);
  });

  it('a detail the flow would reject fails the contract', () => {
    const input = inputOf('booking/submit_booking')!;
    expect(input.safeParse({ date: '2030-01-15', guests: 2 }).success).toBe(true);
    expect(input.safeParse({ date: '15/01/2030', guests: 2 }).success).toBe(false);
    expect(input.safeParse({ date: '2030-01-15', guests: '2' }).success).toBe(false);
  });
});
