/**
 * The dom trigger: decides WHEN a UI flow runs (a `flows:<domain>.<verb>` CustomEvent reached
 * the document) and reports every run's status to the store.
 *
 * Started ONCE from main.tsx, outside React, so StrictMode's double mount cannot abort running
 * flows. Stopped on `import.meta.hot.dispose`, so HMR never leaves a listener of the old module.
 *
 * Route scoping is dom-trigger's own (0.2): flows whose id starts with a prefix in
 * `ROUTE_SCOPED` are registered as *scoped*, so they only listen while a page holds a scope
 * (`<FlowScope prefix="booking/">`, see FlowScope.tsx → `trigger.scope(prefix)`). Scopes are
 * reference-counted; the last release removes those listeners and aborts their runs.
 */
import { Flows } from '@codeinkit/flows/core';
import { DomTrigger, type RunStatus } from '@codeinkit/dom-trigger';
import { serializeError } from '@/lib/flowErrors';
import { flowStatusChanged } from '@/store/slices/flowsSlice';
import type { Ports } from '@/infra/unsafe';

/** Flow-id prefixes that only listen while their route is mounted. */
export const ROUTE_SCOPED = ['booking/'] as const;

export interface DomRuntimeOptions {
  ports: Ports;
  /** `import.meta.glob('./flows/**\/*.ts', { eager: true })` */
  modules: Record<string, unknown>;
  /** Directory prefix of the glob keys. */
  base?: string;
  /** Where to listen. Default: the document. */
  target?: EventTarget;
}

export interface DomRuntime {
  flows: Flows;
  /** `trigger.scope(prefix)` holds a route scope and returns its (idempotent) release. */
  trigger: DomTrigger;
  stop(): void;
}

let current: DomRuntime | null = null;

const isRouteScoped = (flowId: string) => ROUTE_SCOPED.some((prefix) => flowId.startsWith(prefix));

export function startDomTrigger({ ports, modules, base = './flows', target }: DomRuntimeOptions): DomRuntime {
  current?.stop();

  // structuredClone between actions: `undefined`, Dates and nested data survive (JSON would drop them).
  const flows = new Flows({ ports, clone: 'structured' });

  const trigger = new DomTrigger(flows, {
    target,
    runId: ports.ids.uuid,
    // Called for `error` (the flow rejected) and `invalid` (the detail failed the flow's `input`).
    onError: (error, info) => ports.monitor.captureError(error, { ...info }),
  });

  // Registers the flows on the engine and their dom triggers (with each flow's `input` schema).
  trigger.registerModules(modules, { base, registerFlows: true, scoped: isRouteScoped });

  const unsubscribe = trigger.onStatus(({ status, flowId, event, runId, error }: RunStatus) => {
    ports.store.dispatch(flowStatusChanged({ status, flowId, event, runId, error: serializeError(error) }));
  });

  const runtime: DomRuntime = {
    flows,
    trigger,
    stop() {
      trigger.stop();
      unsubscribe();
      if (current === runtime) current = null;
    },
  };

  trigger.start();
  current = runtime;
  return runtime;
}

/** Holds a route scope on the running trigger. A no-op (with a no-op release) before it started. */
export function scopeFlows(prefix: string): () => void {
  return current ? current.trigger.scope(prefix) : () => undefined;
}

/** `trigger.getTarget` of the running trigger, for the dom port's `focus(runId)`. */
export function getRunTarget(runId: string): EventTarget | null {
  return current?.trigger.getTarget(runId) ?? null;
}
