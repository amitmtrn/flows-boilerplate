/**
 * Minimal zod (v3) → TypeScript type text. Shared by the two generators:
 *   contracts.ts  server flows' `input` / `output`  → client/src/infra/contracts.gen.ts
 *   events.ts     client flows' `input`             → client/src/events/events.gen.ts
 *
 * Why a hand-written walker instead of zod-to-json-schema + json-schema-to-typescript: the
 * contract schemas use a small, closed set of zod types, the output must be byte-for-byte
 * deterministic for the `*:check` scripts, and this file has no dependencies at all (it reads
 * `schema._def` structurally, so it needs no `zod` import and runs under ts-node, tsx, jest and
 * vitest alike). An unsupported zod type THROWS, so a contract can never silently become `any`.
 *
 * `mode` picks which side of a schema is printed: `input` is what a caller sends (a field with
 * a default is optional), `output` is what the parsed value looks like.
 */
export type Mode = 'input' | 'output';

interface ZodLike { _def: { typeName?: string; [key: string]: any } }

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const WRAPPERS = ['ZodOptional', 'ZodNullable', 'ZodDefault', 'ZodEffects', 'ZodReadonly', 'ZodBranded', 'ZodCatch'];

function inner(schema: ZodLike): ZodLike {
    const def = schema._def;
    return def.innerType ?? def.schema ?? def.type;
}

/** Is an object key of this schema optional (`key?:`)? */
function isOptional(schema: ZodLike, mode: Mode): boolean {
    const type = schema._def.typeName;
    if (type === 'ZodOptional' || type === 'ZodUnknown' || type === 'ZodAny' || type === 'ZodUndefined') return true;
    if (type === 'ZodDefault' || type === 'ZodCatch') return mode === 'input';
    if (type && WRAPPERS.includes(type)) return isOptional(inner(schema), mode);
    return false;
}

const needsParens = (text: string) => /[|&]/.test(text) && !/^[{[(]/.test(text.trim());

export function zodToTs(schema: unknown, mode: Mode, indent = ''): string {
    const s = schema as ZodLike;
    const def = s?._def;
    if (!def || typeof def.typeName !== 'string') throw new TypeError('zodToTs: not a zod schema');
    const next = `${indent}  `;

    switch (def.typeName) {
        case 'ZodString': return 'string';
        case 'ZodNumber': case 'ZodNaN': return 'number';
        case 'ZodBigInt': return 'string'; // JSON has no bigint
        case 'ZodBoolean': return 'boolean';
        case 'ZodDate': return 'string'; // a Date crosses HTTP as an ISO string
        case 'ZodNull': return 'null';
        case 'ZodUndefined': case 'ZodVoid': return 'undefined';
        case 'ZodAny': case 'ZodUnknown': return 'unknown';
        case 'ZodNever': return 'never';
        case 'ZodLiteral': return JSON.stringify(def.value);
        case 'ZodEnum': return (def.values as string[]).map((v) => JSON.stringify(v)).join(' | ');
        case 'ZodNativeEnum': return [...new Set(Object.values(def.values as object))].map((v) => JSON.stringify(v)).join(' | ');
        case 'ZodOptional': return zodToTs(inner(s), mode, indent);
        case 'ZodNullable': return `${zodToTs(inner(s), mode, indent)} | null`;
        case 'ZodDefault': case 'ZodCatch': case 'ZodReadonly': case 'ZodBranded': return zodToTs(inner(s), mode, indent);
        // refine / preprocess / transform: the wire shape is the inner schema's.
        case 'ZodEffects': return zodToTs(inner(s), mode, indent);
        case 'ZodArray': {
            const item = zodToTs(inner(s), mode, indent);
            return needsParens(item) ? `Array<${item}>` : `${item}[]`;
        }
        case 'ZodTuple': return `[${(def.items as ZodLike[]).map((i) => zodToTs(i, mode, indent)).join(', ')}]`;
        case 'ZodRecord': return `Record<string, ${zodToTs(def.valueType, mode, indent)}>`;
        case 'ZodUnion': case 'ZodDiscriminatedUnion': {
            const options: ZodLike[] = Array.isArray(def.options) ? def.options : [...def.options.values()];
            return options.map((o) => zodToTs(o, mode, indent)).join(' | ');
        }
        case 'ZodObject': {
            const shape: Record<string, ZodLike> = typeof def.shape === 'function' ? def.shape() : def.shape;
            const keys = Object.keys(shape);
            if (keys.length === 0) return 'Record<string, never>';
            const lines = keys.map((key) => {
                const name = IDENTIFIER.test(key) ? key : JSON.stringify(key);
                return `${next}${name}${isOptional(shape[key]!, mode) ? '?' : ''}: ${zodToTs(shape[key], mode, next)};`;
            });
            return `{\n${lines.join('\n')}\n${indent}}`;
        }
        default:
            throw new TypeError(`zodToTs: unsupported zod type ${def.typeName}. Add it to scripts/codegen/zodToTs.ts or simplify the schema.`);
    }
}
