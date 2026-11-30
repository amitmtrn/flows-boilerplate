import { HttpError } from '@lib/httpError';

/**
 * The part of a zod schema these helpers use. Structural, so `lib/` stays free of the zod
 * package: the schemas themselves live in the flow files (`export const input`, `export const output`).
 */
export interface SchemaLike<T> {
    safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
}

/** Validates a flow's input with its exported `input` schema. Answers 400 with the first issues. */
export function parseInput<T>(schema: SchemaLike<T>, value: unknown): T {
    const result = schema.safeParse(value);
    if (result.success) return result.data;

    const message = result.error.issues.slice(0, 3)
        .map((issue) => (issue.path.length ? `${issue.path.map(String).join('.')}: ${issue.message}` : issue.message))
        .join('; ');
    throw new HttpError(400, message || 'invalid input');
}

/**
 * Shapes a flow's result with its exported `output` schema, so the response always matches the
 * generated client contract (unknown keys are dropped). A mismatch is a server bug: 500.
 */
export function shapeOutput<T>(schema: SchemaLike<T>, value: unknown): T {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    throw new Error(`flow output does not match its output schema: ${result.error.issues.map((i) => `${i.path.map(String).join('.')}: ${i.message}`).join('; ')}`);
}
