/** Server-Sent Events wire format (pure). https://html.spec.whatwg.org/multipage/server-sent-events.html */

export const SSE_HEADERS: Readonly<Record<string, string>> = {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Tells nginx-style proxies not to buffer the stream.
    'X-Accel-Buffering': 'no',
};

/** One event frame. `id` is what the client sends back as `Last-Event-ID` when it reconnects. */
export function formatSseEvent(event: { id?: number | string; type?: string; data: unknown }): string {
    const lines: string[] = [];
    if (event.id !== undefined) lines.push(`id: ${event.id}`);
    if (event.type) lines.push(`event: ${event.type}`);
    for (const line of JSON.stringify(event.data ?? null).split('\n')) lines.push(`data: ${line}`);
    return `${lines.join('\n')}\n\n`;
}

/** A comment frame: ignored by clients, but it keeps proxies from closing an idle connection. */
export function formatSseComment(text: string): string {
    return `: ${text.replace(/[\r\n]+/g, ' ')}\n\n`;
}

/** The numeric `Last-Event-ID` of a reconnecting client (header, or `?lastEventId=`), 0 when absent. */
export function parseLastEventId(value: unknown): number {
    const raw = Array.isArray(value) ? value[0] : value;
    const id = Number.parseInt(String(raw ?? ''), 10);
    return Number.isFinite(id) && id > 0 ? id : 0;
}
