/**
 * The dom trigger: decides WHEN a UI flow runs (a `flows:<domain>.<verb>` CustomEvent reached
 * the document) and reports every run's status to the store.
 *
 * Started ONCE from main.tsx, outside React, so StrictMode's double mount cannot abort running
 * flows. Stopped on `import.meta.hot.dispose`, so HMR never leaves a listener of the old module.
 *
 * Route scoping: flows whose id starts with a prefix in `ROUTE_SCOPED` are registered on the
 * Flows instance, but their dom triggers are only attached while a page holds the scope
 * (`<FlowScope prefix="booking/">`, see FlowScope.tsx). Releasing a scope removes those
 * listeners and aborts their runs. dom-trigger 0.1.0-alpha.0 has no scoping helper of its own;
 * this is built on its `register` / `unregister`.
 */
import { Flows } from '@codeinkit/flows/core';
import { DomTrigger, type RunStatus } from '@codeinkit/dom-trigger';
import { serializeError } from '@/lib/flowErrors';
import { flowStatusChanged } from '@/store/slices/flowsSlice';
import type { Ports } from '@/infra/unsafe';

/** Flow-id prefixes that only listen while their route is mounted. */
export const ROUTE_SCOPED = ['booking/'] as const;

interface FlowModule { default?: unknown; triggers?: unknown; input?: unknown }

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
  trigger: DomTrigger;
  /** Attaches the dom triggers of every flow under `prefix`. Returns the release function. */
  scope(prefix: string): () => void;
  stop(): void;
}

let current: DomRuntime | null = null;

const isScoped = (flowId: string) => ROUTE_SCOPED.some((prefix) => flowId.startsWith(prefix));

function toFlowId(key: string, base: string): string {
  const prefix = `${base.replace(/^(\.\/)+/, '').replace(/\/+$/, '')}/`;
  const path = key.replace(/^(\.\/)+/, '');
  return (path.startsWith(prefix) ? path.slice(prefix.length) : path).split('.')[0]!;
}

export function startDomTrigger({ ports, modules, base = './flows', target }: DomRuntimeOptions): DomRuntime {
  current?.stop();

  // structuredClone between actions: `undefined`, Dates and nested data survive (JSON would drop them).
  const flows = new Flows({ ports, clone: 'structured' });
  const registered = new Set(flows.registerModules(modules, { base }));

  const trigger = new DomTrigger(flows, {
    target,
    runId: ports.ids.uuid,
    // Called for `error` (the flow rejected) and `invalid` (the detail failed the flow's `input`).
    onError: (error, info) => ports.monitor.captureError(error, { ...info }),
  });

  const dom = Object.entries(modules as Record<string, FlowModule>)
    .map(([key, mod]) => ({ flowId: toFlowId(key, base), mod }))
    .filter(({ flowId, mod }) => registered.has(flowId) && Array.isArray(mod.triggers));

  const attach = (flowId: string, mod: FlowModule) => trigger.register(flowId, mod.triggers as unknown[], { input: mod.input as never });

  for (const { flowId, mod } of dom) if (!isScoped(flowId)) attach(flowId, mod);

  const unsubscribe = trigger.onStatus(({ status, flowId, event, runId, error }: RunStatus) => {
    ports.store.dispatch(flowStatusChanged({ status, flowId, event, runId, error: serializeError(error) }));
  });

  const holders = new Map<string, number>();

  const runtime: DomRuntime = {
    flows,
    trigger,
    scope(prefix) {
      const scoped = dom.filter(({ flowId }) => flowId.startsWith(prefix));
      const count = holders.get(prefix) ?? 0;
      holders.set(prefix, count + 1);
      if (count === 0) for (const { flowId, mod } of scoped) attach(flowId, mod);

      let released = false;
      return () => {
        if (released) return;
        released = true;
        const left = (holders.get(prefix) ?? 1) - 1;
        holders.set(prefix, left);
        // Removes the listeners and aborts the running and queued runs of these flows.
        if (left === 0) for (const { flowId } of scoped) trigger.unregister(flowId);
      };
    },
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
  return current ? current.scope(prefix) : () => undefined;
}

/** `trigger.getTarget` of the running trigger, for the dom port's `focus(runId)`. */
export function getRunTarget(runId: string): EventTarget | null {
  return current?.trigger.getTarget(runId) ?? null;
}
