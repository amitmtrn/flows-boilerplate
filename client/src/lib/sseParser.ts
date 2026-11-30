/**
 * Incremental parser for a `text/event-stream` body (pure: text in, events out).
 *
 * The browser's `EventSource` cannot send an `Authorization` header, so the server port reads the
 * stream with `fetch` and feeds the decoded chunks in here. A chunk may end anywhere, even in the
 * middle of a line: the remainder is kept until the next `feed`.
 */
export interface SseEvent {
  /** The last `id:` seen on the stream (it persists across events, as in the spec). */
  id: string | null;
  /** The `event:` field, `message` when the frame had none. */
  event: string;
  /** The `data:` lines joined with `\n`. */
  data: string;
}

export interface SseParser {
  feed(chunk: string): void;
  /** The last event id seen so far: what to send as `Last-Event-ID` when reconnecting. */
  lastEventId(): string | null;
}

export function createSseParser(onEvent: (event: SseEvent) => void): SseParser {
  let buffer = '';
  let lastId: string | null = null;
  let eventName = '';
  let dataLines: string[] = [];

  function dispatch() {
    if (dataLines.length > 0) onEvent({ id: lastId, event: eventName || 'message', data: dataLines.join('\n') });
    eventName = '';
    dataLines = [];
  }

  function line(text: string) {
    if (text === '') return dispatch();
    if (text.startsWith(':')) return; // comment (heartbeat)

    const colon = text.indexOf(':');
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'data') dataLines.push(value);
    else if (field === 'event') eventName = value;
    else if (field === 'id' && !value.includes('\0')) lastId = value;
    // `retry` and unknown fields are ignored
  }

  return {
    feed(chunk) {
      buffer += chunk;
      for (;;) {
        const match = /\r\n|\n|\r/.exec(buffer);
        if (!match) return;
        // A lone `\r` at the very end may be the first half of `\r\n`: wait for the next chunk.
        if (match[0] === '\r' && match.index === buffer.length - 1) return;
        const text = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        line(text);
      }
    },
    lastEventId: () => lastId,
  };
}
