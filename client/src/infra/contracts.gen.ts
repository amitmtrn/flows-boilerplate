// GENERATED FILE - DO NOT EDIT.
// Source: the `triggers`, `input` and `output` exports of server/src/flows/**.
// Regenerate with `npm run contracts`; `npm run contracts:check` fails when this file is stale.

/** Every server flow with an HTTP trigger: where it lives and what it takes and returns. */
export interface ServerFlows {
  'account/get_account': {
    method: 'GET';
    path: 'account';
    input: unknown;
    output: unknown;
  };
  'account/update_account': {
    method: 'PATCH';
    path: 'account';
    input: unknown;
    output: unknown;
  };
  'booking/confirm_booking': {
    method: 'POST';
    path: 'bookings/:id/confirm';
    input: {
      id: string;
    };
    output: {
      jobId: string;
    };
  };
  'booking/create_booking': {
    method: 'POST';
    path: 'bookings';
    input: {
      date: string;
      guests: number;
      note?: string;
    };
    output: {
      _id: string;
      date: string;
      guests: number;
      note: string | null;
      status: "held" | "confirmed";
      createdAt: string;
      updatedAt: string;
    };
  };
  'booking/list_bookings': {
    method: 'GET';
    path: 'bookings';
    input: Record<string, never>;
    output: {
      _id: string;
      date: string;
      guests: number;
      note: string | null;
      status: "held" | "confirmed";
      createdAt: string;
      updatedAt: string;
    }[];
  };
  'health/get_health': {
    method: 'GET';
    path: 'health';
    input: unknown;
    output: unknown;
  };
  'jobs/get_job': {
    method: 'GET';
    path: 'jobs/:id';
    input: {
      id: string;
    };
    output: {
      id: string;
      type: string;
      status: "queued" | "running" | "done" | "failed";
      progress: number;
      result?: unknown;
      error: string | null;
      lastEventId: number;
    };
  };
  'jobs/job_events': {
    method: 'GET';
    path: 'jobs/:id/events';
    input: {
      id: string;
    };
    output: unknown;
  };
  'note/create_note': {
    method: 'POST';
    path: 'notes';
    input: unknown;
    output: unknown;
  };
  'note/delete_note': {
    method: 'DELETE';
    path: 'notes/:id';
    input: unknown;
    output: unknown;
  };
  'note/get_note': {
    method: 'GET';
    path: 'notes/:id';
    input: unknown;
    output: unknown;
  };
  'note/list_notes': {
    method: 'GET';
    path: 'notes';
    input: unknown;
    output: unknown;
  };
  'note/update_note': {
    method: 'PUT';
    path: 'notes/:id';
    input: unknown;
    output: unknown;
  };
}

export type ServerFlowId = keyof ServerFlows;

/** Runtime twin of `ServerFlows`: the server port maps a flow id to its method and path with it. */
export const serverRoutes: { readonly [K in ServerFlowId]: { readonly method: ServerFlows[K]['method']; readonly path: ServerFlows[K]['path'] } } = {
  'account/get_account': { method: 'GET', path: 'account' },
  'account/update_account': { method: 'PATCH', path: 'account' },
  'booking/confirm_booking': { method: 'POST', path: 'bookings/:id/confirm' },
  'booking/create_booking': { method: 'POST', path: 'bookings' },
  'booking/list_bookings': { method: 'GET', path: 'bookings' },
  'health/get_health': { method: 'GET', path: 'health' },
  'jobs/get_job': { method: 'GET', path: 'jobs/:id' },
  'jobs/job_events': { method: 'GET', path: 'jobs/:id/events' },
  'note/create_note': { method: 'POST', path: 'notes' },
  'note/delete_note': { method: 'DELETE', path: 'notes/:id' },
  'note/get_note': { method: 'GET', path: 'notes/:id' },
  'note/list_notes': { method: 'GET', path: 'notes' },
  'note/update_note': { method: 'PUT', path: 'notes/:id' },
};
