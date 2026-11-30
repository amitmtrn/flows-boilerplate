/** Pure helpers about errors that travel through UI flows. */

export interface SerializedFlowError {
  name: string;
  message: string;
  code: string | null;
}

/** An abort is not a failure: the trigger marks the run `cancelled`, and no fallback runs. */
export function isAbortError(error: unknown): boolean {
  const e = error as { name?: unknown; code?: unknown } | null;
  return e?.name === 'AbortError' || e?.code === 'ABORT_ERR';
}

/** `fallbackOn` of every UI flow: everything except an abort falls back. */
export function isNotAbort(error: unknown): boolean {
  return !isAbortError(error);
}

/** A plain object for the redux store (errors are not serializable). */
export function serializeError(error: unknown): SerializedFlowError | null {
  if (error === undefined || error === null) return null;
  const e = error as { name?: unknown; message?: unknown; code?: unknown; issues?: Array<{ path?: unknown[]; message?: string }> };

  // A zod error from the trigger's `input` validation: name the first issues.
  if (Array.isArray(e.issues)) {
    const message = e.issues.slice(0, 3).map((i) => `${(i.path ?? []).join('.') || 'detail'}: ${i.message}`).join('; ');
    return { name: 'ValidationError', message, code: 'INVALID_DETAIL' };
  }

  return {
    name: typeof e.name === 'string' ? e.name : 'Error',
    message: typeof e.message === 'string' ? e.message : String(error),
    code: typeof e.code === 'string' ? e.code : null,
  };
}

/** `ctx.signal` of an action as a DOM AbortSignal (the dom trigger always passes a real one). */
export function signalOf(ctx: { signal?: unknown } | undefined): AbortSignal | undefined {
  return ctx?.signal as AbortSignal | undefined;
}

/**
 * For an action that keeps going after an `await`: the engine only checks the signal BETWEEN
 * actions, so a step that acts after waiting must check it itself.
 */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason ?? Object.assign(new Error('aborted'), { name: 'AbortError', code: 'ABORT_ERR' });
}
