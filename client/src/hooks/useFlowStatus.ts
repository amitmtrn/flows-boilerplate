import type { UiEventName } from '@/events/events.gen';
import { useAppSelector } from '@/store/hooks';
import { selectFlowStatus } from '@/store/slices/flowsSlice';

/**
 * The status of the latest run started by a UI event, from the `flows` slice (written by the dom
 * trigger). Organisms use it for pending and error states, so flows never set a "loading" flag.
 */
export function useFlowStatus(event: UiEventName) {
  const run = useAppSelector((state) => selectFlowStatus(state, event));

  return {
    status: run?.status ?? 'idle',
    runId: run?.runId ?? null,
    error: run?.error ?? null,
    isPending: run?.status === 'running',
  } as const;
}
