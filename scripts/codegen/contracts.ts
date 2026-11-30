/**
 * Generates client/src/infra/contracts.gen.ts from the server flows.
 *
 * For every file under server/src/flows that exports an `http` trigger it emits the flow id, the
 * HTTP method and path, and the TypeScript types of its `input` / `output` zod exports (`unknown`
 * when a flow exports none). The client's server port (`unsafe.server.call(flowId, { input })`)
 * is typed by, and routed through, that file.
 *
 * Run:   npm run contracts          write the file
 *        npm run contracts:check    exit 1 when the file on disk is stale (CI)
 *
 * It runs inside the server's module context (scripts/run-in-server.mjs), because it requires
 * the flow files. Flows value-import only actions, lib and npm packages: no database is touched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { zodToTs } from './zodToTs';

export interface FlowContract {
    flowId: string;
    method: string;
    path: string;
    input: string;
    output: string;
}

export const SERVER_FLOWS_DIR = path.resolve(__dirname, '../../server/src/flows');
export const CONTRACTS_FILE = path.resolve(__dirname, '../../client/src/infra/contracts.gen.ts');

const HEADER = [
    '// GENERATED FILE - DO NOT EDIT.',
    '// Source: the `triggers`, `input` and `output` exports of server/src/flows/**.',
    '// Regenerate with `npm run contracts`; `npm run contracts:check` fails when this file is stale.',
].join('\n');

/** `{ 'booking/create_booking': <module> }` for every flow file, in sorted order. */
export function loadFlowModules(dir: string = SERVER_FLOWS_DIR): Record<string, any> {
    const modules: Record<string, any> = {};
    const walk = (current: string) => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (/\.ts$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) {
                const flowId = path.relative(dir, full).replace(/\.ts$/, '').split(path.sep).join('/');
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                modules[flowId] = require(full);
            }
        }
    };
    walk(dir);
    return modules;
}

/** One contract per flow that has an http trigger (its first one), sorted by flow id. */
export function collectContracts(modules: Record<string, any>): FlowContract[] {
    return Object.keys(modules).sort().flatMap((flowId) => {
        const mod = modules[flowId];
        const trigger = (Array.isArray(mod?.triggers) ? mod.triggers : []).find((t: any) => t?.type === 'http');
        if (!trigger) return [];
        return [{
            flowId,
            method: String(trigger.method || 'GET').toUpperCase(),
            path: String(trigger.path || flowId).replace(/^\/+/, ''),
            input: mod.input ? zodToTs(mod.input, 'input', '    ') : 'unknown',
            output: mod.output ? zodToTs(mod.output, 'output', '    ') : 'unknown',
        }];
    });
}

export function renderContracts(contracts: FlowContract[]): string {
    const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

    const types = contracts.map((c) => [
        `  ${quote(c.flowId)}: {`,
        `    method: ${quote(c.method)};`,
        `    path: ${quote(c.path)};`,
        `    input: ${c.input};`,
        `    output: ${c.output};`,
        '  };',
    ].join('\n')).join('\n');

    const routes = contracts.map((c) => `  ${quote(c.flowId)}: { method: ${quote(c.method)}, path: ${quote(c.path)} },`).join('\n');

    return [
        HEADER,
        '',
        '/** Every server flow with an HTTP trigger: where it lives and what it takes and returns. */',
        'export interface ServerFlows {',
        types,
        '}',
        '',
        'export type ServerFlowId = keyof ServerFlows;',
        '',
        '/** Runtime twin of `ServerFlows`: the server port maps a flow id to its method and path with it. */',
        'export const serverRoutes: { readonly [K in ServerFlowId]: { readonly method: ServerFlows[K][\'method\']; readonly path: ServerFlows[K][\'path\'] } } = {',
        routes,
        '};',
        '',
    ].join('\n');
}

export function generateContracts(dir: string = SERVER_FLOWS_DIR): string {
    return renderContracts(collectContracts(loadFlowModules(dir)));
}

/** True when `file` holds exactly what the generator produces now. */
export function isUpToDate(generated: string, file: string = CONTRACTS_FILE): boolean {
    return fs.existsSync(file) && fs.readFileSync(file, 'utf8') === generated;
}

if (require.main === module) {
    const generated = generateContracts();
    const relative = path.relative(path.resolve(__dirname, '../..'), CONTRACTS_FILE);

    if (process.argv.includes('--check')) {
        if (!isUpToDate(generated)) {
            console.error(`✖ ${relative} is stale. Run \`npm run contracts\` and commit the result.`);
            process.exit(1);
        }
        console.log(`✔ ${relative} is up to date`);
    } else {
        fs.mkdirSync(path.dirname(CONTRACTS_FILE), { recursive: true });
        fs.writeFileSync(CONTRACTS_FILE, generated);
        console.log(`✔ wrote ${relative}`);
    }
}
