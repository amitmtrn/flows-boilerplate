import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { RunStatusName } from '@codeinkit/dom-trigger';
import type { SerializedFlowError } from '@/lib/flowErrors';

/**
 * The status of the latest run of every UI event, written by the dom trigger's `onStatus`
 * (see triggers/dom.ts) and read with `useFlowStatus(event)`. This is how an organism shows a
 * pending or failed state without its flow doing anything for it.
 */
export interface FlowRunStatus {
  status: Exclude<RunStatusName, 'dropped'>;
  runId: string;
  flowId: string;
  error: SerializedFlowError | null;
}

export interface FlowStatusChange {
  event: string;
  flowId: string;
  status: RunStatusName;
  runId: string;
  error: SerializedFlowError | null;
}

interface FlowsState {
  byEvent: Record<string, FlowRunStatus>;
}

const initialState: FlowsState = { byEvent: {} };

const flowsSlice = createSlice({
  name: 'flows',
  initialState,
  reducers: {
    flowStatusChanged(state, action: PayloadAction<FlowStatusChange>) {
      const { event, flowId, status, runId, error } = action.payload;
      // `dropped` is an extra event that arrived while a run was active (a double click):
      // the active run is still the truth, so it must not overwrite `running`.
      if (status === 'dropped') return;
      state.byEvent[event] = { status, runId, flowId, error };
    },
  },
  selectors: {
    selectFlowStatus: (state, event: string): FlowRunStatus | undefined => state.byEvent[event],
  },
});

export const { flowStatusChanged } = flowsSlice.actions;
export const { selectFlowStatus } = flowsSlice.selectors;

export default flowsSlice.reducer;
