/**
 * The UI ratchet scanner: the client twin of server/tests/support/archCheck.ts.
 *
 * Input: a map of path (relative to client/src) → source text. Output: violations (they fail the
 * test unless baselined) and warnings (reported, never failing). Layers and denied imports come
 * from scripts/uiLayers.mjs, the same table eslint.config.js is generated from; the rules are
 * listed there.
 */
import ts from 'typescript';
import { BROWSER_GLOBALS, COLOUR_LITERAL, EVENT_NAME, IO_GLOBALS, deniedImport, layerOf } from '../../scripts/uiLayers.mjs';

export interface Violation { rule: string; file: string; line: number; message: string }
export interface UiReport { violations: Violation[]; warnings: Violation[] }

/** rule → file → number of violations that are tolerated (for now). */
export type Baseline = Record<string, Record<string, number>>;

interface Layer { name: string; dir: string; checks: string[]; imports: Array<{ rule: string; message: string }> }
interface ImportRef { spec: string; line: number; names: string[] }

const EVENT_PREFIX = 'flows:';
/** Files that ARE the event plumbing: they pass event names through, they do not choose them. */
const EVENT_PLUMBING = [/^events\//, /^hooks\/useEmit\.ts$/, /^hooks\/useFlowEvent\.ts$/, /^infra\/domPort\.ts$/, /^storybook\//];
const STORY = /\.stories\.tsx?$/;
/** Components that need a story (UI-008). */
const NEEDS_STORY = /^components\/(atoms|molecules|organisms)\/.+\.tsx$/;

const lineOf = (sf: ts.SourceFile, node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

/** Value imports, re-exports and dynamic imports. `import type` is erased at build time, so it is skipped. */
function valueImports(sf: ts.SourceFile): ImportRef[] {
  const refs: ImportRef[] = [];

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const names: string[] = [];
      if (clause?.name) names.push('default');
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) if (!element.isTypeOnly) names.push((element.propertyName ?? element.name).text);
      }
      const namespace = !!clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings);
      const erased = !!clause && (clause.isTypeOnly || (!clause.name && !namespace && names.length === 0 && !!clause.namedBindings));
      if (!erased) refs.push({ spec: node.moduleSpecifier.text, line: lineOf(sf, node), names: namespace ? ['*'] : names });
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && !node.isTypeOnly) {
      refs.push({ spec: node.moduleSpecifier.text, line: lineOf(sf, node), names: ['*'] });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      refs.push({ spec: node.arguments[0].text, line: lineOf(sf, node), names: ['*'] });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return refs;
}

/** Names a file declares itself (parameters, variables, functions, imports): a local `window` is not the global. */
function localNames(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  const bind = (name: ts.BindingName) => {
    if (ts.isIdentifier(name)) names.add(name.text);
    else for (const element of name.elements) if (!ts.isOmittedExpression(element)) bind(element.name);
  };
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) bind(node.name);
    else if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) names.add(node.name.text);
    else if (ts.isImportSpecifier(node) || ts.isNamespaceImport(node)) names.add(node.name.text);
    else if (ts.isImportClause(node) && node.name) names.add(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return names;
}

/** Is this identifier a READ of a variable (not a property name, a key, a type or a declaration)? */
function isReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) || ts.isTypeReferenceNode(parent) || ts.isTypeQueryNode(parent)) return false;
  if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent)
    || ts.isPropertyDeclaration(parent) || ts.isJsxAttribute(parent) || ts.isBindingElement(parent)) && parent.name === node) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return false;
  if ((ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isFunctionDeclaration(parent) || ts.isImportSpecifier(parent)) && parent.name === node) return false;
  return true;
}

/** References to one of `globals` (`fetch(…)`, `window.x`, `typeof document`), unless the file declares that name. */
function globalUses(sf: ts.SourceFile, globals: string[]): Array<{ name: string; line: number }> {
  const locals = localNames(sf);
  const wanted = new Set(globals.filter((name) => !locals.has(name)));
  const hits: Array<{ name: string; line: number }> = [];
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && wanted.has(node.text) && isReference(node)) hits.push({ name: node.text, line: lineOf(sf, node) });
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

const calleeName = (call: ts.CallExpression) => (ts.isIdentifier(call.expression) ? call.expression.text
  : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : null);

const stringOf = (node: ts.Node | undefined) => (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null);

/** `{ type: 'dom', event: 'booking.submit' }` entries of a flow file's `export const triggers = [...]`. */
function domTriggers(sf: ts.SourceFile): Array<{ event: string; line: number }> {
  const found: Array<{ event: string; line: number }> = [];
  for (const statement of sf.statements) {
    if (!ts.isVariableStatement(statement) || !ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== 'triggers' || !declaration.initializer) continue;
      let list: ts.Expression = declaration.initializer;
      while (ts.isAsExpression(list) || ts.isSatisfiesExpression(list) || ts.isParenthesizedExpression(list)) list = list.expression;
      if (!ts.isArrayLiteralExpression(list)) continue;
      for (const element of list.elements) {
        if (!ts.isObjectLiteralExpression(element)) continue;
        const prop = (key: string) => {
          const p = element.properties.find((x): x is ts.PropertyAssignment => ts.isPropertyAssignment(x) && (ts.isIdentifier(x.name) || ts.isStringLiteral(x.name)) && x.name.text === key);
          return stringOf(p?.initializer);
        };
        const event = prop('event');
        if (prop('type') === 'dom' && event) found.push({ event, line: lineOf(sf, element) });
      }
    }
  }
  return found;
}

/** `EXTERNAL: <event>  <who dispatches it>` lines of a flow's leading comment: a documented outside source (UI-006). */
function externalSources(text: string): Set<string> {
  const header = (ts.getLeadingCommentRanges(text, 0) ?? []).map((r) => text.slice(r.pos, r.end)).join('\n');
  const events = new Set<string>();
  for (const match of header.matchAll(/EXTERNAL\s*:\s*([a-z][a-z0-9.-]*)\s+\S/g)) events.add(match[1]!);
  return events;
}

export function checkUi(files: Record<string, string>): UiReport {
  const violations: Violation[] = [];
  const warnings: Violation[] = [];
  const report = (rule: string, file: string, line: number, message: string) => violations.push({ rule, file, line, message });

  const emitted: Array<{ event: string; file: string; line: number }> = [];
  const triggers: Array<{ event: string; file: string; line: number; external: boolean }> = [];

  for (const file of Object.keys(files).sort()) {
    if (!/\.tsx?$/.test(file) || file.endsWith('.d.ts')) continue;
    const text = files[file]!;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const layer = layerOf(file) as Layer | undefined;
    const plumbing = EVENT_PLUMBING.some((pattern) => pattern.test(file));

    // UI-001 / UI-002 / UI-003 / UI-004 / UIF-001: denied imports of the file's layer.
    if (layer) {
      for (const ref of valueImports(sf)) {
        const denied = deniedImport(layer, ref.spec, ref.names) as { rule: string; message: string } | undefined;
        if (denied) report(denied.rule, file, ref.line, `${layer.name} imports "${ref.spec}". ${denied.message}`);
      }
    }
    const checks = new Set(layer?.checks ?? []);

    // UI-004 / UIF-001: globals.
    if (checks.has('io')) {
      for (const use of globalUses(sf, IO_GLOBALS)) report('UI-004', file, use.line, `${layer!.name} uses \`${use.name}\`: no network I/O in components. Read through a hook in src/hooks/, write by emitting an event`);
    }
    if (checks.has('browser-free')) {
      for (const use of globalUses(sf, BROWSER_GLOBALS)) report('UIF-001', file, use.line, `${layer!.name} uses \`${use.name}\`: flows code is browser-free. Reach the browser through a port on \`unsafe\``);
    }

    const visit = (node: ts.Node) => {
      // UI-002: raw events below the organisms.
      if (checks.has('events')) {
        if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'CustomEvent') {
          report('UI-002', file, lineOf(sf, node), `${layer!.name} constructs a CustomEvent: raise a callback; an organism emits the event with useEmit`);
        }
        if (ts.isCallExpression(node) && calleeName(node) === 'dispatchEvent') {
          report('UI-002', file, lineOf(sf, node), `${layer!.name} calls dispatchEvent: raise a callback; an organism emits the event with useEmit`);
        }
      }

      // UI-004: `server.call(...)` / `x.server.call(...)`.
      if (checks.has('io') && ts.isPropertyAccessExpression(node) && node.name.text === 'call') {
        const target = node.expression;
        const isServer = (ts.isIdentifier(target) && target.text === 'server') || (ts.isPropertyAccessExpression(target) && target.name.text === 'server');
        if (isServer) report('UI-004', file, lineOf(sf, node), `${layer!.name} uses server.call: emit an event; the UI flow calls the server through its port`);
      }

      // UI-007: inline style and colour literals.
      if (checks.has('style')) {
        if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === 'style') {
          report('UI-007', file, lineOf(sf, node), 'inline `style=`: use Tailwind theme classes (tokens)');
        }
        const literal = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)
          ? node.text : null;
        const colour = literal !== null && !ts.isImportDeclaration(node.parent) ? COLOUR_LITERAL.exec(literal) : null;
        if (colour) report('UI-007', file, lineOf(sf, node), `colour literal "${colour[0]}": use a token class (bg-primary, text-norn-gold-text, ...)`);
      }

      // UI-005: collect what is emitted.
      if (!plumbing) {
        if (ts.isCallExpression(node) && (calleeName(node) === 'emit' || calleeName(node) === 'emitOnDocument')) {
          const candidates = node.arguments.slice(0, 2).map(stringOf).filter((value): value is string => value !== null);
          const event = candidates.find((value) => EVENT_NAME.test(value));
          if (event) emitted.push({ event, file, line: lineOf(sf, node) });
          else if (node.arguments.length > 0 && candidates.length === 0 && layer && !STORY.test(file)) {
            report('UI-005', file, lineOf(sf, node), 'the event name of this emit is not a string literal, so it cannot be checked against the flows');
          }
        }
        if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'CustomEvent') {
          const type = stringOf(node.arguments?.[0]);
          if (type?.startsWith(EVENT_PREFIX)) emitted.push({ event: type.slice(EVENT_PREFIX.length), file, line: lineOf(sf, node) });
        }
      }

      ts.forEachChild(node, visit);
    };
    visit(sf);

    // UI-006: collect what is listened to.
    if (file.startsWith('flows/')) {
      const external = externalSources(text);
      for (const trigger of domTriggers(sf)) triggers.push({ ...trigger, file, external: external.has(trigger.event) });
    }

    // UI-008: every atom, molecule and organism has a story next to it.
    if (NEEDS_STORY.test(file) && !STORY.test(file)) {
      const story = file.replace(/\.tsx$/, '.stories.tsx');
      if (!(story in files)) report('UI-008', file, 1, `no story: add ${story.split('/').pop()} next to the component`);
    }
  }

  // UI-005: an emitted event nobody listens to is an error (a typo, or a flow that was removed).
  const listened = new Set(triggers.map((trigger) => trigger.event));
  for (const emit of emitted) {
    if (!listened.has(emit.event)) report('UI-005', emit.file, emit.line, `"${EVENT_PREFIX}${emit.event}" is emitted but no flow has a dom trigger for it (orphan event)`);
  }

  // UI-006: a trigger nobody emits is only a warning: the source may be outside this code base.
  const emittedNames = new Set(emitted.map((emit) => emit.event));
  for (const trigger of triggers) {
    if (!emittedNames.has(trigger.event) && !trigger.external) {
      warnings.push({ rule: 'UI-006', file: trigger.file, line: trigger.line, message: `dom trigger "${trigger.event}" has no emitter in src/. Emit it, or document the source in the FLOW MAP: "EXTERNAL: ${trigger.event}  <who dispatches it>"` });
    }
  }

  const order = (a: Violation, b: Violation) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule);
  return { violations: violations.sort(order), warnings: warnings.sort(order) };
}

// ---------------------------------------------------------------- the ratchet

export interface RatchetResult {
  /** More violations of a rule in a file than the baseline allows: new debt. */
  added: Array<{ rule: string; file: string; allowed: number; found: number; details: Violation[] }>;
  /** Fewer than the baseline says: debt was paid, the baseline must be lowered to lock it in. */
  fixed: Array<{ rule: string; file: string; allowed: number; found: number }>;
}

/** Counts per rule and file, in the shape of the baseline file. */
export function countViolations(violations: Violation[]): Baseline {
  const counts: Baseline = {};
  for (const v of violations) {
    counts[v.rule] ??= {};
    counts[v.rule]![v.file] = (counts[v.rule]![v.file] ?? 0) + 1;
  }
  return counts;
}

/** The baseline can only go down: anything above it is `added`, anything below it is `fixed`. */
export function compareWithBaseline(violations: Violation[], baseline: Baseline): RatchetResult {
  const found = countViolations(violations);
  const result: RatchetResult = { added: [], fixed: [] };
  const keys = new Set<string>();
  for (const source of [found, baseline]) for (const [rule, byFile] of Object.entries(source)) for (const file of Object.keys(byFile)) keys.add(`${rule}\n${file}`);

  for (const key of [...keys].sort()) {
    const [rule, file] = key.split('\n') as [string, string];
    const allowed = baseline[rule]?.[file] ?? 0;
    const count = found[rule]?.[file] ?? 0;
    if (count > allowed) result.added.push({ rule, file, allowed, found: count, details: violations.filter((v) => v.rule === rule && v.file === file) });
    if (count < allowed) result.fixed.push({ rule, file, allowed, found: count });
  }
  return result;
}
