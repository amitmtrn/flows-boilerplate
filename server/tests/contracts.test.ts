/**
 * The client contract (client/src/infra/contracts.gen.ts) is generated from the server flows.
 * This test is the offline twin of `npm run contracts:check`: it fails when the file is stale.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { CONTRACTS_FILE, collectContracts, generateContracts, isUpToDate, loadFlowModules, renderContracts } from '../../scripts/codegen/contracts';
import { zodToTs } from '../../scripts/codegen/zodToTs';

describe('contracts codegen', () => {
    it('client/src/infra/contracts.gen.ts is up to date (run `npm run contracts`)', () => {
        expect(fs.readFileSync(CONTRACTS_FILE, 'utf8')).toBe(generateContracts());
    });

    it('is deterministic and starts with the do-not-edit header', () => {
        const first = generateContracts();
        expect(generateContracts()).toBe(first);
        expect(first.startsWith('// GENERATED FILE - DO NOT EDIT.')).toBe(true);
    });

    it('lists every flow that has an http trigger, sorted, and no flow without one', () => {
        const modules = loadFlowModules();
        const ids = collectContracts(modules).map((c) => c.flowId);

        expect(ids).toEqual([...ids].sort());
        expect(ids).toEqual(expect.arrayContaining(['booking/create_booking', 'booking/confirm_booking', 'booking/list_bookings', 'jobs/get_job', 'jobs/job_events', 'note/create_note']));
        expect(ids).not.toContain('booking/run_confirm_job');
        expect(ids).not.toContain('note/archive_stale_notes');
        expect(Object.keys(modules).filter((id) => (modules[id].triggers ?? []).some((t: any) => t.type === 'http'))).toEqual(ids);
    });

    it('takes method, path, input and output from the flow exports', () => {
        const [contract] = collectContracts({
            'x/do': { triggers: [{ type: 'interval' }, { type: 'http', method: 'post', path: '/things/:id' }], input: z.object({ id: z.string() }), output: z.object({ ok: z.boolean() }) },
            'x/none': { triggers: [{ type: 'interval' }] },
        });
        expect(contract).toMatchObject({ flowId: 'x/do', method: 'POST', path: 'things/:id' });
        const text = renderContracts([contract!]);
        expect(text).toContain("'x/do': {\n    method: 'POST';\n    path: 'things/:id';\n    input: {\n      id: string;\n    };\n    output: {\n      ok: boolean;\n    };\n  };");
        expect(text).toContain("'x/do': { method: 'POST', path: 'things/:id' },");
    });

    it('detects a stale file, a missing file and an up-to-date one', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contracts-'));
        const file = path.join(dir, 'contracts.gen.ts');
        const generated = generateContracts();

        expect(isUpToDate(generated, file)).toBe(false);
        fs.writeFileSync(file, generated);
        expect(isUpToDate(generated, file)).toBe(true);
        fs.writeFileSync(file, generated.replace("path: 'bookings'", "path: 'reservations'"));
        expect(isUpToDate(generated, file)).toBe(false);
        fs.rmSync(dir, { recursive: true });
    });
});

describe('zodToTs', () => {
    const ts = (schema: unknown, mode: 'input' | 'output' = 'output') => zodToTs(schema, mode).replace(/\s+/g, ' ');

    it('prints primitives, literals, enums, arrays, unions, records and nullables', () => {
        expect(ts(z.string())).toBe('string');
        expect(ts(z.number().int().min(1))).toBe('number');
        expect(ts(z.literal('a'))).toBe('"a"');
        expect(ts(z.enum(['a', 'b']))).toBe('"a" | "b"');
        expect(ts(z.array(z.string()))).toBe('string[]');
        expect(ts(z.array(z.union([z.string(), z.number()])))).toBe('Array<string | number>');
        expect(ts(z.record(z.number()))).toBe('Record<string, number>');
        expect(ts(z.string().nullable())).toBe('string | null');
        expect(ts(z.date())).toBe('string');
        expect(ts(z.object({}))).toBe('Record<string, never>');
    });

    it('marks optional keys, and a defaulted key as optional on the input side only', () => {
        const schema = z.object({ a: z.string(), b: z.number().optional(), c: z.boolean().default(false), 'd-e': z.unknown() });
        expect(ts(schema, 'input')).toBe('{ a: string; b?: number; c?: boolean; "d-e"?: unknown; }');
        expect(ts(schema, 'output')).toBe('{ a: string; b?: number; c: boolean; "d-e"?: unknown; }');
    });

    it('looks through refinements and transforms', () => {
        expect(ts(z.string().trim().refine((s) => s.length > 0))).toBe('string');
        expect(ts(z.object({ n: z.coerce.number() }))).toBe('{ n: number; }');
    });

    it('throws for a zod type it does not know, instead of emitting any', () => {
        expect(() => zodToTs(z.map(z.string(), z.string()), 'output')).toThrow(/unsupported zod type ZodMap/);
        expect(() => zodToTs({}, 'output')).toThrow(/not a zod schema/);
    });
});
