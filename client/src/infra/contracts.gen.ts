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
  'health/get_health': {
    method: 'GET';
    path: 'health';
    input: unknown;
    output: unknown;
  };
  'note/create_note': {
    method: 'POST';
    path: 'notes';
    input: {
      title: string;
      body?: string;
      tags?: string[];
    };
    output: {
      _id: string;
      title: string;
      body: string;
      tags: string[];
      archived: boolean;
      createdAt: string;
      updatedAt: string;
    };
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
    input: {
      id: string;
      title?: string;
      body?: string;
      tags?: string[];
      archived?: boolean;
    };
    output: {
      _id: string;
      title: string;
      body: string;
      tags: string[];
      archived: boolean;
      createdAt: string;
      updatedAt: string;
    };
  };
}

export type ServerFlowId = keyof ServerFlows;

/** Runtime twin of `ServerFlows`: the server port maps a flow id to its method and path with it. */
export const serverRoutes: { readonly [K in ServerFlowId]: { readonly method: ServerFlows[K]['method']; readonly path: ServerFlows[K]['path'] } } = {
  'account/get_account': { method: 'GET', path: 'account' },
  'account/update_account': { method: 'PATCH', path: 'account' },
  'health/get_health': { method: 'GET', path: 'health' },
  'note/create_note': { method: 'POST', path: 'notes' },
  'note/delete_note': { method: 'DELETE', path: 'notes/:id' },
  'note/get_note': { method: 'GET', path: 'notes/:id' },
  'note/list_notes': { method: 'GET', path: 'notes' },
  'note/update_note': { method: 'PUT', path: 'notes/:id' },
};
