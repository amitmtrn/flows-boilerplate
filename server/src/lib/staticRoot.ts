/**
 * Picks the folder http-trigger serves for GETs outside `/api`.
 *
 * `candidates` are ordered by preference: the built SPA first, the committed placeholder last.
 * The first one that holds an `index.html` wins. When none does, the last candidate is returned,
 * so the caller always gets a path and the placeholder stays the answer of last resort.
 *
 * Pure: the filesystem check is the `hasIndex` argument, supplied by `index.ts`.
 */
export function pickStaticRoot(candidates: readonly string[], hasIndex: (dir: string) => boolean): string {
    if (candidates.length === 0) throw new Error('pickStaticRoot needs at least one candidate');
    return candidates.find((dir) => hasIndex(dir)) ?? candidates[candidates.length - 1];
}
