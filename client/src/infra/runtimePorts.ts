/** The small browser-API ports: clock, ids, log, monitor. */
import type { Ports } from './unsafe';

export function createClockPort(): Ports['clock'] {
  return {
    now: () => Date.now(),
    /** Resolves after `ms`; rejects with the abort reason as soon as `signal` aborts. */
    sleep: (ms, signal) => new Promise<void>((resolve, reject) => {
      const reason = () => signal?.reason ?? Object.assign(new Error('aborted'), { name: 'AbortError', code: 'ABORT_ERR' });
      if (signal?.aborted) return reject(reason());
      const onAbort = () => { clearTimeout(timer); reject(reason()); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    }),
  };
}

export function createIdsPort(): Ports['ids'] {
  return {
    uuid: () => {
      const crypto = globalThis.crypto;
      if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
      // Older webviews (non-secure contexts) have no randomUUID.
      return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    },
  };
}

export function createLogPort(options: { debug?: boolean } = {}): Ports['log'] {
  const write = (level: 'debug' | 'info' | 'warn' | 'error') => (message: string, meta?: unknown) => {
    if (level === 'debug' && !options.debug) return;
    console[level](`[flows] ${message}`, ...(meta === undefined ? [] : [meta]));
  };
  return { debug: write('debug'), info: write('info'), warn: write('warn'), error: write('error') };
}

/** Stub: logs to the console. Replace the body with Sentry / Crashlytics when one is added. */
export function createMonitorPort(): Ports['monitor'] {
  return {
    captureError: (error, context) => { console.error('[monitor]', error, ...(context ? [context] : [])); },
  };
}
