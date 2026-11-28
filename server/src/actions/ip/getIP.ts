/**
 * Resolves the client IP and puts it on `data.headers.ip`.
 *
 * Place this FIRST in a flow so later actions (audit records, rate limits) can read it without
 * touching `unsafe.req` themselves.
 */

export async function getIP(data: { headers?: Record<string, any> }) {
    const headers = data.headers ?? {};

    // x-forwarded-for is a comma-separated chain; the left-most entry is the original client.
    const forwarded = typeof headers['x-forwarded-for'] === 'string'
        ? headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined;

    const ip = forwarded || (headers['x-real-ip'] as string | undefined) || null;

    return { ...data, headers: { ...headers, ip } };
}
