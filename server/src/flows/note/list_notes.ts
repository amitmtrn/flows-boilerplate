/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/LIST_NOTES.TS                                          — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/notes?page=1&limit=20&archived=false&tag=intro                 ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • parseListQuery        normalise pagination + filters                ║
 * ║    • queryNotes            run the paged query                           ║
 * ║    • formatNotes           shape the response envelope                   ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { toNoteResponse } from '@lib/noteResponse';
import type { Unsafe } from '@infra/unsafe';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'GET', path: 'notes' }];
export default [
    getIP,
    verifyAuthToken,
    getUser,
    parseListQuery,
    queryNotes,
    formatNotes,
];

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

interface ListQuery {
    page: number;
    limit: number;
    archived: boolean;
    tag: string | null;
}

async function parseListQuery(data: { query?: Record<string, string> }) {
    const query = data.query ?? {};

    const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
    const requested = Number.parseInt(query.limit ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT;
    const limit = Math.min(MAX_LIMIT, Math.max(1, requested));

    const list: ListQuery = {
        page,
        limit,
        archived: query.archived === 'true',
        tag: query.tag?.trim() || null,
    };

    return { ...data, list };
}

async function queryNotes(data: { list: ListQuery }, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const filter: Record<string, unknown> = {
        accountId: unsafe.state.account!._id,
        archived: data.list.archived,
    };
    if (data.list.tag) filter.tags = data.list.tag;

    const [documents, total] = await Promise.all([
        unsafe.models.Note.find(filter)
            .sort({ createdAt: -1 })
            .skip((data.list.page - 1) * data.list.limit)
            .limit(data.list.limit),
        unsafe.models.Note.countDocuments(filter),
    ]);

    const notes: NoteResponse[] = documents.map(toNoteResponse);

    return { ...data, notes, total };
}

function formatNotes(data: { notes: NoteResponse[]; total: number; list: ListQuery }) {
    return {
        response: {
            result: data.notes,
            pagination: {
                page: data.list.page,
                limit: data.list.limit,
                total: data.total,
                pages: Math.ceil(data.total / data.list.limit),
            },
            success: true,
        },
    };
}
