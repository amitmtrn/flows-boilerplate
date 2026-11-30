import type mongoose from 'mongoose';
import type { IAccount } from './account';
import type { IBooking } from './booking';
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

/** The registry of models, built once at boot by `infra/models/index.ts`. */
export interface Models {
    Account: mongoose.Model<IAccount>;
    Note: mongoose.Model<INote>;
    Booking: mongoose.Model<IBooking>;
    [key: string]: mongoose.Model<any>;
}

/**
 * Per-request mutable slots (`unsafe.state`). Discouraged: used only for Mongoose documents,
 * which cannot survive the JSON clone the framework applies to `data` between actions.
 * Every key a flow uses must be declared in that flow's FLOW MAP `STATE:` block.
 */
export interface State {
    account?: IAccount;
    note?: INote;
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
