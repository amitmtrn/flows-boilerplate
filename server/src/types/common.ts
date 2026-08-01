import type http from 'node:http';
import type mongoose from 'mongoose';
import type { IAccount } from './account';
import type { INote } from './note';

/**
 * `data` — the value threaded through a flow's actions.
 *
 * CRITICAL: the framework runs `JSON.parse(JSON.stringify(data))` between every action, so
 * `data` must stay JSON-serializable. Mongoose documents, model classes, `req`/`res` and
 * anything with methods belong on `unsafe`, never here.
 */
export interface FlowData {
    requestId?: string;
    params?: Record<string, string>;
    query?: Record<string, string>;
    headers?: Record<string, any>;
    body?: Record<string, any>;
    [key: string]: any;
}

/** The registry of models built by the src/flows/models/<Name>/init.ts fragments. */
export interface Models {
    Account: mongoose.Model<IAccount>;
    Note: mongoose.Model<INote>;
    [key: string]: mongoose.Model<any>;
}

/**
 * `unsafe` — the shared, non-serialized context. Actions should take at most one `unsafe`
 * parameter and prefer `data` wherever possible; `unsafe` exists for things that cannot
 * survive a JSON round-trip.
 */
export interface UnsafeContext {
    models: Models;
    module: {
        mongoose: typeof mongoose;
        crypto: typeof import('node:crypto');
    };
    services: Record<string, unknown>;
    /** Set by the `getUser` action. Absent on unauthenticated flows. */
    account?: IAccount;
    req?: http.IncomingMessage;
    res?: http.ServerResponse;
    [key: string]: any;
}

/** What a terminal action returns. http-trigger reads these fields off the flow result. */
export interface FlowResponse {
    status?: number;
    response?: any;
    redirect?: string;
    headers?: Record<string, string>;
    httpSent?: boolean;
}

/** The `triggers` export shape recognised by @codeinkit/http-trigger. */
export interface HttpTriggerDefinition {
    type: 'http';
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    /** Registered as `/api/<path>`; `:name` segments land in `data.params`. */
    path: string;
}
