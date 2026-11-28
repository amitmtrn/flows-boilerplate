/**
 * Architecture self-scan. Pure: takes `{ 'actions/auth/x.ts': '<source>' }` (paths relative to
 * `server/src`) and returns the rule violations. Uses only the TypeScript parser (no program,
 * no type information), so it is fast and runs offline.
 *
 * Rules mirror Skuld's FLOW rules (see .skuld/rules.json, tier "strict"):
 *   ARCH-001 actions import only `@lib/*` (FLOW-001/002/003)
 *   ARCH-002 lib is pure; actions and lib avoid I/O, time, randomness, module state (FLOW-004/005/006)
 *   ARCH-003 flows compose actions; no infra / Node / DB SDK / other flows
 *   ARCH-004 types hold interfaces and type aliases only
 *   ARCH-005 only boot, triggers and scripts value-import infra
 *   ARCH-006 every exported action is used by a flow (FLOW-010)
 *   ARCH-007 FLOW MAP header matches the array and the STATE block (FLOW-013)
 *   ARCH-008 no bare "*" tsconfig path alias (checked on disk by the test, see bareStarAliases)
 */
import { builtinModules } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

export interface Violation { rule: string; file: string; line: number; message: string }

/** The only npm packages `lib/` may value-import. httpError re-exports HttpError from it. */
export const ALLOWED_LIB_PACKAGES = ['@codeinkit/http-trigger/dist'];

const ALIASES: Record<string, string> = { '@actions/': 'actions', '@infra/': 'infra', '@lib/': 'lib', '@type/': 'types' };
const FLOW_DENIED_PACKAGES = ['mongoose', 'firebase-admin', 'winston'];

// ---------------------------------------------------------------- imports

interface ImportRef { spec: string; typeOnly: boolean; line: number; names: string[]; namespace: boolean }

/** Every import / re-export / require() / import() in a file. `typeOnly` imports are erased at runtime. */
function collectImports(sf: ts.SourceFile): ImportRef[] {
    const refs: ImportRef[] = [];
    const line = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    const visit = (n: ts.Node): void => {
        if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
            const c = n.importClause;
            const bindings = c?.namedBindings;
            const named = bindings && ts.isNamedImports(bindings) ? bindings.elements : [];
            const allInlineType = !!c && !c.name && !!bindings && ts.isNamedImports(bindings)
                && named.length > 0 && named.every((e) => e.isTypeOnly);
            refs.push({
                spec: n.moduleSpecifier.text,
                typeOnly: !!c && (c.isTypeOnly || allInlineType),
                line: line(n),
                names: named.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text),
                namespace: !!bindings && ts.isNamespaceImport(bindings),
            });
        } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
            refs.push({ spec: n.moduleSpecifier.text, typeOnly: n.isTypeOnly, line: line(n), names: [], namespace: false });
        } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) {
            const e = n.moduleReference.expression;
            refs.push({ spec: ts.isStringLiteral(e) ? e.text : '<dynamic>', typeOnly: n.isTypeOnly, line: line(n), names: [], namespace: true });
        } else if (ts.isCallExpression(n)
            && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) {
            const a = n.arguments[0];
            refs.push({ spec: a && ts.isStringLiteralLike(a) ? a.text : '<dynamic>', typeOnly: false, line: line(n), names: [], namespace: true });
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return refs;
}

/** Which src layer (and path inside it, without extension) an import points at. null = outside src / npm. */
function targetOf(file: string, spec: string): { layer: string; path: string } | null {
    for (const [prefix, layer] of Object.entries(ALIASES)) {
        if (spec.startsWith(prefix)) return { layer, path: `${layer}/${spec.slice(prefix.length)}` };
    }
    if (!spec.startsWith('.')) return null;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    return resolved.startsWith('..') ? null : { layer: resolved.split('/')[0]!, path: resolved.replace(/\.ts$/, '') };
}

const isNodeBuiltin = (spec: string) => spec.startsWith('node:') || builtinModules.includes(spec.split('/')[0]!);
const isRelative = (spec: string) => spec.startsWith('.');

// ---------------------------------------------------------------- forbidden constructs

const RANDOM_CALLS = new Set(['randomUUID', 'randomBytes', 'randomInt', 'randomFillSync', 'randomFill', 'getRandomValues']);

const unwrap = (e: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e)
        ? unwrap(e.expression) : e;

/** Non-determinism and I/O that must come through ports (process.env, clock, randomness, timers, network, console). */
function forbiddenConstructs(sf: ts.SourceFile): { line: number; what: string }[] {
    const out: { line: number; what: string }[] = [];
    const add = (n: ts.Node, what: string) => out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, what });
    const isId = (e: ts.Node, name: string) => ts.isIdentifier(e) && e.text === name;

    const visit = (n: ts.Node): void => {
        if (ts.isPropertyAccessExpression(n) && isId(n.expression, 'process') && n.name.text === 'env') add(n, 'process.env');
        if (ts.isElementAccessExpression(n) && isId(n.expression, 'process')
            && ts.isStringLiteralLike(n.argumentExpression) && n.argumentExpression.text === 'env') add(n, 'process.env');
        if (ts.isPropertyAccessExpression(n) && isId(n.expression, 'console')) add(n, `console.${n.name.text}`);
        if (ts.isNewExpression(n) && isId(n.expression, 'Date') && !n.arguments?.length) add(n, 'new Date() without arguments');
        if (ts.isCallExpression(n)) {
            const c = n.expression;
            if (ts.isPropertyAccessExpression(c)) {
                const obj = ts.isIdentifier(c.expression) ? c.expression.text : '';
                const name = c.name.text;
                if (obj === 'Date' && name === 'now') add(n, 'Date.now()');
                else if (obj === 'Math' && name === 'random') add(n, 'Math.random()');
                else if (obj === 'performance' && name === 'now') add(n, 'performance.now()');
                else if (obj === 'crypto' && (RANDOM_CALLS.has(name) || /random|uuid/i.test(name))) add(n, `crypto.${name}()`);
                else if (obj === 'globalThis' && ['setTimeout', 'setInterval', 'fetch'].includes(name)) add(n, `${name}()`);
            } else if (ts.isIdentifier(c)) {
                if (['setTimeout', 'setInterval', 'fetch'].includes(c.text)) add(n, `${c.text}()`);
                else if (RANDOM_CALLS.has(c.text)) add(n, `${c.text}()`);
            }
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return out;
}

/** Top-level `let`/`var`, or a top-level mutable container literal that the file later mutates. */
function moduleState(sf: ts.SourceFile, text: string): { line: number; what: string }[] {
    const out: { line: number; what: string }[] = [];
    const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    for (const st of sf.statements) {
        if (!ts.isVariableStatement(st) || st.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) continue;
        if (!(st.declarationList.flags & ts.NodeFlags.Const)) {
            out.push({ line: lineOf(st), what: 'top-level let/var (module state)' });
            continue;
        }
        for (const d of st.declarationList.declarations) {
            if (!ts.isIdentifier(d.name) || !d.initializer) continue;
            const init = unwrap(d.initializer);
            const container = ts.isObjectLiteralExpression(init) || ts.isArrayLiteralExpression(init)
                || (ts.isNewExpression(init) && ts.isIdentifier(init.expression)
                    && ['Map', 'Set', 'WeakMap', 'WeakSet', 'Array', 'Object'].includes(init.expression.text));
            const n = d.name.text.replace(/[$]/g, '\\$');
            const mutated = new RegExp(`\\b${n}\\s*\\.\\s*(set|add|push|pop|shift|unshift|splice|delete|clear|sort|reverse|fill)\\s*\\(`).test(text)
                || new RegExp(`\\b${n}\\s*(\\.\\w+|\\[[^\\]]*\\])\\s*[-+*/|&?]{0,2}=(?!=)`).test(text);
            if (container && mutated) out.push({ line: lineOf(d), what: `top-level const "${d.name.text}" is mutated (module state)` });
        }
    }
    return out;
}

// ---------------------------------------------------------------- flows: FLOW MAP header

/** Step name of an array element: `withRetry(withTimeout(verifyAuthToken as Action, ...))` -> `verifyAuthToken`. */
function stepName(e: ts.Expression): string {
    const x = unwrap(e);
    if (ts.isIdentifier(x)) return x.text;
    if (ts.isCallExpression(x) && x.arguments[0]) return stepName(x.arguments[0]);
    if ((ts.isFunctionExpression(x)) && x.name) return x.name.text;
    return '<anonymous>';
}

/** Bullets under `ACTIONS:` / `STATE (unsafe.state):` in the leading comment. Section ends at a blank line or next header. */
function parseFlowMap(sf: ts.SourceFile, text: string) {
    const range = (ts.getLeadingCommentRanges(text, 0) ?? []).find((r) => r.kind === ts.SyntaxKind.MultiLineCommentTrivia);
    const result = { actions: null as { name: string; line: number }[] | null, actionsLine: 1, state: [] as { name: string; line: number }[] };
    if (!range) return result;
    const base = sf.getLineAndCharacterOfPosition(range.pos).line + 1;
    const rows = text.slice(range.pos, range.end).split('\n')
        .map((l) => l.replace(/^\s*\/?\*+\/?/, '').replace(/[║╔╗╚╝═╠╣]/g, ' ').trim());
    let section: 'actions' | 'state' | null = null;
    let seen = false;
    rows.forEach((row, i) => {
        if (/^ACTIONS\s*:/i.test(row)) { section = 'actions'; seen = false; result.actions = []; result.actionsLine = base + i; return; }
        if (/^STATE\b.*:/i.test(row)) { section = 'state'; seen = false; return; }
        if (!row) { if (seen) section = null; return; }
        if (/^[A-Za-z][\w ()._-]*:$/.test(row)) { section = null; return; }
        const m = /^[•*-]\s*(?:unsafe\.state\.)?([A-Za-z_$][\w$]*)/.exec(row);
        if (!section || !m) return;
        seen = true;
        (section === 'actions' ? result.actions! : result.state).push({ name: m[1]!, line: base + i });
    });
    return result;
}

/** `unsafe.state.<key> = ...` (or `state.<key> = ...`) assignments, via the AST so comments are ignored. */
function stateWrites(sf: ts.SourceFile): Map<string, number> {
    const writes = new Map<string, number>();
    const visit = (n: ts.Node): void => {
        if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
            && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
            const l = n.left;
            const key = ts.isPropertyAccessExpression(l) ? l.name.text
                : ts.isElementAccessExpression(l) && ts.isStringLiteralLike(l.argumentExpression) ? l.argumentExpression.text : null;
            const holder = ts.isPropertyAccessExpression(l) || ts.isElementAccessExpression(l) ? l.expression : null;
            const isState = !!holder && ((ts.isPropertyAccessExpression(holder) && holder.name.text === 'state')
                || (ts.isIdentifier(holder) && holder.text === 'state'));
            if (key && isState && !writes.has(key)) writes.set(key, sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1);
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return writes;
}

// ---------------------------------------------------------------- the checker

export function checkArchitecture(files: Record<string, string>): Violation[] {
    const violations: Violation[] = [];
    const report = (rule: string, file: string, line: number, message: string) => violations.push({ rule, file, line, message });

    const parsed = new Map<string, { sf: ts.SourceFile; text: string; imports: ImportRef[] }>();
    for (const [file, text] of Object.entries(files)) {
        if (file.endsWith('.d.ts') || !file.endsWith('.ts')) continue;
        const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
        parsed.set(file, { sf, text, imports: collectImports(sf) });
    }

    // Exports of each action file: the names ARCH-006 expects some flow to import.
    const actionExports = new Map<string, { name: string; line: number; file: string }[]>();
    const usedActionNames = new Set<string>(); // `<actionPath>#<name>`; `<actionPath>#*` for namespace imports

    for (const [file, { sf, text, imports }] of parsed) {
        const layer = file.split('/')[0]!;
        const values = imports.filter((i) => !i.typeOnly);

        if (layer === 'actions') {
            const isIndex = path.posix.basename(file) === 'index.ts';
            const dir = path.posix.dirname(file);
            for (const i of values) {
                const ownFolder = isIndex && isRelative(i.spec) && targetOf(file, i.spec)?.path.startsWith(`${dir}/`);
                if (!i.spec.startsWith('@lib/') && !ownFolder) {
                    report('ARCH-001', file, i.line, `action value-imports "${i.spec}"; actions may only import @lib/* (use "import type" for types, read I/O from the unsafe ports)`);
                }
            }
        }

        if (layer === 'lib') {
            for (const i of values) {
                const t = targetOf(file, i.spec);
                const ok = i.spec.startsWith('@lib/') || (isRelative(i.spec) && t?.layer === 'lib') || ALLOWED_LIB_PACKAGES.includes(i.spec);
                if (!ok) report('ARCH-002', file, i.line, `lib value-imports "${i.spec}"; lib is pure (allowed: @lib/*, relative inside lib, ${ALLOWED_LIB_PACKAGES.join(', ')})`);
            }
        }

        if (layer === 'actions' || layer === 'lib') {
            for (const f of forbiddenConstructs(sf)) report('ARCH-002', file, f.line, `${layer} uses ${f.what}; take it from a port (clock, ids, config, log) or pass it in`);
            for (const m of moduleState(sf, text)) report('ARCH-002', file, m.line, `${layer} has ${m.what}`);
        }

        if (layer === 'flows') {
            for (const i of values) {
                const t = targetOf(file, i.spec);
                const bad = i.spec.startsWith('@infra/') ? 'must not import infra; use the ports through "unsafe"'
                    : isNodeBuiltin(i.spec) ? 'must not import Node built-ins; I/O belongs in infra behind ports'
                    : FLOW_DENIED_PACKAGES.includes(i.spec.split('/')[0]!) ? 'must not import I/O SDKs; use ports'
                    : i.spec.startsWith('@actions/') && !/^@actions\/[^/]+\/[^/]+$/.test(i.spec) ? 'import actions as @actions/<domain>/<name>'
                    : t?.layer === 'flows' ? 'must not import another flow file'
                    : null;
                if (bad) report('ARCH-003', file, i.line, `flow value-imports "${i.spec}": ${bad}`);
            }
            for (const f of forbiddenConstructs(sf).filter((x) => x.what === 'process.env')) report('ARCH-003', file, f.line, 'flow reads process.env; use the config port');
        }

        if (layer === 'types') {
            for (const i of values) report('ARCH-004', file, i.line, `types file value-imports "${i.spec}"; use "import type"`);
            for (const st of sf.statements) {
                const ambient = ts.canHaveModifiers(st) && ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
                const runtime = ts.isVariableStatement(st) || ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)
                    || ts.isEnumDeclaration(st) || ts.isExportAssignment(st);
                if (runtime && !ambient) report('ARCH-004', file, sf.getLineAndCharacterOfPosition(st.getStart(sf)).line + 1, 'types file declares a runtime value; only interfaces and type aliases are allowed');
            }
        }

        // ARCH-005: dependency direction around infra.
        if (['actions', 'lib', 'flows', 'types'].includes(layer)) {
            for (const i of values) {
                if (targetOf(file, i.spec)?.layer === 'infra') report('ARCH-005', file, i.line, `${layer} value-imports infra ("${i.spec}"); only boot, triggers and scripts may. Use "import type"`);
            }
        }
        if (layer === 'infra') {
            for (const i of imports) {
                const l = targetOf(file, i.spec)?.layer;
                if (l === 'actions' || l === 'flows') report('ARCH-005', file, i.line, `infra imports ${l} ("${i.spec}"); infra must not depend on actions or flows`);
            }
        }

        // Collect what ARCH-006 needs.
        if (layer === 'actions') {
            const list: { name: string; line: number; file: string }[] = [];
            const isFn = (e?: ts.Expression) => !!e && (ts.isArrowFunction(unwrap(e)) || ts.isFunctionExpression(unwrap(e)));
            const local = new Map<string, number>();
            const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
            for (const st of sf.statements) {
                const exported = !!ts.getModifiers(st as ts.HasModifiers)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
                if (ts.isFunctionDeclaration(st) && st.name) {
                    if (exported) list.push({ name: st.name.text, line: lineOf(st), file });
                    local.set(st.name.text, lineOf(st));
                } else if (ts.isVariableStatement(st)) {
                    for (const d of st.declarationList.declarations) {
                        if (ts.isIdentifier(d.name) && isFn(d.initializer)) {
                            if (exported) list.push({ name: d.name.text, line: lineOf(d), file });
                            local.set(d.name.text, lineOf(d));
                        }
                    }
                } else if (ts.isExportDeclaration(st) && !st.moduleSpecifier && st.exportClause && ts.isNamedExports(st.exportClause)) {
                    for (const e of st.exportClause.elements) {
                        const src = (e.propertyName ?? e.name).text;
                        if (!e.isTypeOnly && local.has(src)) list.push({ name: e.name.text, line: lineOf(e), file });
                    }
                }
            }
            actionExports.set(file.replace(/\.ts$/, '').replace(/\/index$/, ''), list);
        }
        if (layer === 'flows') {
            for (const i of values) {
                if (!/^@actions\//.test(i.spec)) continue;
                const key = i.spec.replace('@actions/', 'actions/').replace(/\/index$/, '');
                if (i.namespace) usedActionNames.add(`${key}#*`);
                i.names.forEach((n) => usedActionNames.add(`${key}#${n}`));
            }
        }
    }

    // ARCH-006: orphan actions.
    for (const [key, list] of actionExports) {
        for (const e of list) {
            if (!usedActionNames.has(`${key}#${e.name}`) && !usedActionNames.has(`${key}#*`)) {
                report('ARCH-006', e.file, e.line, `action "${e.name}" is exported but no flow imports it (dead code; delete it or use it in a flow)`);
            }
        }
    }

    // ARCH-007: FLOW MAP header vs array vs STATE.
    for (const [file, { sf, text, imports }] of parsed) {
        if (!file.startsWith('flows/')) continue;
        const exp = sf.statements.find((s): s is ts.ExportAssignment => ts.isExportAssignment(s) && !s.isExportEquals);
        const arr = exp && unwrap(exp.expression);
        if (!arr || !ts.isArrayLiteralExpression(arr)) continue;
        const steps = arr.elements.map(stepName);
        if (!steps.some((s) => s !== '<anonymous>')) continue;

        const map = parseFlowMap(sf, text);
        if (!map.actions) {
            report('ARCH-007', file, 1, 'flow has no "ACTIONS:" list in its leading FLOW MAP comment');
            continue;
        }
        const bullets = map.actions.map((a) => a.name);
        if (bullets.join('|') !== steps.join('|')) {
            report('ARCH-007', file, map.actionsLine, `ACTIONS header [${bullets.join(', ')}] does not match export default [${steps.join(', ')}]`);
        }

        // Files of the actions this flow uses, plus the flow itself.
        const used = new Set(steps);
        const sources: { file: string; sf: ts.SourceFile }[] = [{ file, sf }];
        for (const i of imports.filter((x) => !x.typeOnly && x.spec.startsWith('@actions/'))) {
            if (!i.names.some((n) => used.has(n))) continue;
            const base = `actions/${i.spec.slice('@actions/'.length)}`;
            const hit = [`${base}.ts`, `${base}/index.ts`].find((p) => parsed.has(p));
            if (hit) sources.push({ file: hit, sf: parsed.get(hit)!.sf });
        }
        const writes = new Map<string, string>();
        for (const s of sources) for (const k of stateWrites(s.sf).keys()) if (!writes.has(k)) writes.set(k, s.file);

        const declared = new Set(map.state.map((s) => s.name));
        for (const s of map.state) {
            if (!writes.has(s.name)) report('ARCH-007', file, s.line, `STATE declares "${s.name}" but no action in this flow writes unsafe.state.${s.name}`);
        }
        for (const [key, from] of writes) {
            if (!declared.has(key)) report('ARCH-007', file, map.actionsLine, `unsafe.state.${key} is written in ${from} but not declared in this flow's STATE block`);
        }
    }

    return violations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
}

// ---------------------------------------------------------------- ARCH-008 helper

/** Bare `"*"`-style keys in `compilerOptions.paths` of a tsconfig text (JSONC comments allowed). */
export function bareStarAliases(tsconfigText: string): string[] {
    const { config } = ts.parseConfigFileTextToJson('tsconfig.json', tsconfigText);
    return Object.keys(config?.compilerOptions?.paths ?? {}).filter((k) => k === '*');
}
