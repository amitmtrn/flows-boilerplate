/**
 * The client's layer table: ONE definition, two consumers.
 *
 *   • eslint.config.js             turns it into `no-restricted-imports` / `no-restricted-globals` /
 *                                  `no-restricted-syntax` per layer (fast feedback in the editor)
 *   • tests/support/uiCheck.ts     the UI ratchet scanner (`npm test`), which also checks what
 *                                  ESLint cannot: orphan events (UI-005/006) and missing stories (UI-008)
 *
 * Paths are relative to client/src. An import pattern is `name` (that module and anything under
 * it) or `prefix/**`; `exact` entries match one module only. `import type` is always allowed: it is erased at build time.
 *
 * Rules:
 *   UI-001  imports only point down: pages > templates > organisms > molecules > atoms; code
 *           outside the UI layers never imports a component or a page
 *   UI-002  no CustomEvent / dispatchEvent (or event hooks) in atoms, molecules, templates
 *   UI-003  no store, query, infra or app-state imports in atoms and molecules (templates: no store, no navigation)
 *   UI-004  no fetch, apiClient, infra/*, server.call or flows runtime in components/** and pages/**
 *   UI-005  every emitted event has a dom-trigger flow                        (scanner only)
 *   UI-006  every dom trigger has an emitter or a documented external source  (scanner only, warning)
 *   UI-007  no hex colours or inline `style=` in components and pages
 *   UI-008  every atom, molecule and organism has a story                     (scanner only)
 *   UIF-001 flows code (actions/, lib/, flows/) is browser-free: no document, window,
 *           localStorage, sessionStorage, navigator, fetch or React
 */

/** `domain.verb`: the event-name grammar of @codeinkit/dom-trigger. */
export const EVENT_NAME = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;

/** A hex colour (#rgb, #rgba, #rrggbb, #rrggbbaa) or a colour function, inside a string. */
export const COLOUR_LITERAL = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])|\b(?:rgba?|hsla?)\(/;

export const BROWSER_GLOBALS = ['document', 'window', 'localStorage', 'sessionStorage', 'navigator', 'fetch'];
export const IO_GLOBALS = ['fetch', 'XMLHttpRequest', 'EventSource', 'WebSocket'];

const deny = (rule, message, patterns, names) => ({ rule, message, patterns, ...(names ? { names } : {}) });
/** Exactly these modules (a pattern would also match everything under them). */
const denyExact = (rule, message, exact) => ({ rule, message, patterns: [], exact });

const components = (...layers) => layers.map((layer) => `@/components/${layer}/**`);
const STORE = ['@/store', 'react-redux', '@reduxjs/toolkit'];
const QUERY = ['@tanstack/react-query', '@/lib/queryKeys'];
const INFRA = ['@/infra/**', '@/config/**'];
const APP_STATE = ['@/hooks/**', '@/contexts/**', '@/providers/**'];
const EVENTS = ['@/events/**', '@/hooks/useEmit', '@/hooks/useFlowEvent', '@/hooks/useFlowStatus'];
const FLOWS_RUNTIME = ['@/flows/**', '@/actions/**', '@/triggers/dom', '@codeinkit/flows', '@codeinkit/flows-hoa', '@codeinkit/dom-trigger'];
const REACT = ['react', 'react-dom', 'react-redux', 'react-router-dom', 'react-i18next', '@tanstack/react-query'];
const UI = ['@/components/**', '@/pages/**', '@/storybook/**'];
const NAVIGATION = ['useNavigate', 'Navigate', 'NavLink', 'Link', 'useParams', 'useSearchParams', 'useLocation'];

const upward = (layer, above) => deny('UI-001', `${layer} may only import layers below them (pages > templates > organisms > molecules > atoms).`, above);
const noIo = deny('UI-004', 'Components and pages do no I/O: no infra, no API client. Read through a hook in src/hooks/, write by emitting an event (useEmit).', INFRA);
const noFlows = deny('UI-004', 'Components and pages do not run flows: emit an event (useEmit) and let the dom trigger run the flow.', FLOWS_RUNTIME);
const noUi = deny('UI-001', 'Only the UI layers import components and pages; this code must work without them.', UI);

/**
 * `dir`      folder under src/ (files below it belong to the layer)
 * `stories`  'exclude': `*.stories.tsx` are not part of the layer (they have their own entry)
 * `imports`  denied VALUE imports
 * `checks`   'events' (UI-002), 'io' (UI-004), 'style' (UI-007), 'browser-free' (UIF-001)
 */
export const LAYERS = [
  {
    name: 'atoms',
    dir: 'components/atoms',
    stories: 'exclude',
    imports: [
      upward('Atoms', [...components('molecules', 'organisms', 'templates'), '@/pages/**']),
      deny('UI-002', 'Atoms raise callbacks, never events.', [...EVENTS, '@/triggers/**']),
      deny('UI-003', 'Atoms take props, callbacks and tokens: no store, no queries, no app state.', [...STORE, ...QUERY, ...APP_STATE]),
      noIo, noFlows,
    ],
    checks: ['events', 'io', 'style'],
  },
  {
    name: 'molecules',
    dir: 'components/molecules',
    stories: 'exclude',
    imports: [
      upward('Molecules', [...components('organisms', 'templates'), '@/pages/**']),
      deny('UI-002', 'Molecules raise callbacks, never events.', [...EVENTS, '@/triggers/**']),
      deny('UI-003', 'Molecules compose atoms with local UI state: no store, no queries, no app state.', [...STORE, ...QUERY, ...APP_STATE]),
      noIo, noFlows,
    ],
    checks: ['events', 'io', 'style'],
  },
  {
    name: 'organisms',
    dir: 'components/organisms',
    stories: 'exclude',
    imports: [upward('Organisms', [...components('templates'), '@/pages/**']), noIo, noFlows, deny('UI-004', 'Organisms do not scope flows: the page does.', ['@/triggers/**'])],
    checks: ['io', 'style'],
  },
  {
    name: 'templates',
    dir: 'components/templates',
    stories: 'exclude',
    imports: [
      upward('Templates', ['@/pages/**']),
      deny('UI-002', 'Templates are layout only: no events.', [...EVENTS, '@/triggers/**']),
      deny('UI-003', 'Templates are layout only: no store, no queries.', [...STORE, ...QUERY]),
      deny('UI-003', 'Templates are layout only: navigation decisions belong to the page.', ['react-router-dom'], NAVIGATION),
      noIo, noFlows,
    ],
    checks: ['events', 'io', 'style'],
  },
  {
    name: 'pages',
    dir: 'pages',
    stories: 'exclude',
    // A page may import `@/triggers/FlowScope` (flow scoping), nothing else of the flows runtime.
    imports: [noIo, noFlows],
    checks: ['io', 'style'],
  },
  {
    name: 'stories',
    dir: 'components',
    stories: 'only',
    imports: [
      deny('UI-004', 'Stories never reach the real server or Firebase: use the fakes in @/storybook/.', [...INFRA, '@/providers/**']),
      noFlows,
    ],
    checks: ['io', 'style'],
  },
  {
    name: 'storybook',
    dir: 'storybook',
    imports: [deny('UI-004', 'Story support never reaches the real server or Firebase.', [...INFRA, '@/providers/**']), noFlows],
    checks: ['io'],
  },
  { name: 'hooks', dir: 'hooks', imports: [noUi, deny('UI-001', 'Hooks read state and emit events; they do not run flows.', ['@/flows/**', '@/actions/**', '@/triggers/**'])], checks: [] },
  { name: 'infra', dir: 'infra', imports: [noUi, deny('UI-001', 'Infra is below flows, actions and hooks.', ['@/flows/**', '@/actions/**', '@/hooks/**'])], checks: [] },
  { name: 'store', dir: 'store', imports: [noUi, deny('UI-001', 'The store is plain state: no I/O, no flows.', [...INFRA, '@/flows/**', '@/actions/**', '@/hooks/**', '@/providers/**'])], checks: [] },
  { name: 'events', dir: 'events', imports: [noUi], checks: [] },
  { name: 'triggers', dir: 'triggers', imports: [noUi], checks: [] },
  {
    name: 'flows',
    dir: 'flows',
    imports: [
      noUi,
      deny('UI-001', 'A UI flow composes actions: it imports @/actions/*, @/lib/*, zod and the HOAs. I/O reaches actions through ports.', [...INFRA, '@/store', '@/hooks/**', '@/flows/**', '@/triggers/**', '@/events/**', '@/providers/**', '@/contexts/**', '@/i18n/**']),
      deny('UIF-001', 'Flows code is browser-free: no React.', REACT),
    ],
    checks: ['browser-free'],
  },
  {
    name: 'actions',
    dir: 'actions',
    imports: [
      noUi,
      deny('UI-001', 'A UI action imports only @/lib/* and slice action creators (@/store/slices/*). Everything else is a port on `unsafe`.', [...INFRA, '@/store/index', '@/store/hooks', '@/hooks/**', '@/flows/**', '@/actions/**', '@/triggers/**', '@/events/**', '@/providers/**', '@/contexts/**', '@/i18n/**']),
      denyExact('UI-001', 'A UI action never imports the store itself: dispatch through the `store` port.', ['@/store']),
      deny('UIF-001', 'Flows code is browser-free: no React.', REACT),
    ],
    checks: ['browser-free'],
  },
  {
    name: 'lib',
    dir: 'lib',
    imports: [
      noUi,
      deny('UI-001', 'lib/ is pure: constants and functions of their arguments. Code with side effects belongs in infra/.', [...INFRA, '@/store', '@/hooks/**', '@/flows/**', '@/actions/**', '@/triggers/**', '@/events/**', '@/providers/**', '@/contexts/**', '@/i18n/**']),
      deny('UIF-001', 'Flows code is browser-free: no React.', REACT),
    ],
    checks: ['browser-free'],
  },
];

/** The denied-import entry of `layer` that `spec` (importing `names`) hits, or undefined. */
export function deniedImport(layer, spec, names = []) {
  return layer.imports.find((entry) => {
    const hit = entry.exact?.includes(spec) || entry.patterns.some((pattern) => matchesPattern(spec, pattern));
    return hit && (!entry.names || names.some((name) => entry.names.includes(name)));
  });
}

/** Does a module specifier match an import pattern of this table? */
export function matchesPattern(spec, pattern) {
  if (pattern.endsWith('/**')) return spec.startsWith(pattern.slice(0, -2));
  return spec === pattern || spec.startsWith(`${pattern}/`);
}

const isStory = (file) => /\.stories\.tsx?$/.test(file);

/** The layer a file (path relative to src/) belongs to, or undefined. */
export function layerOf(file) {
  return LAYERS.find((layer) => file.startsWith(`${layer.dir}/`)
    && (layer.stories === 'only' ? isStory(file) : layer.stories === 'exclude' ? !isStory(file) : true));
}

// ------------------------------------------------------------------ ESLint

const SYNTAX = {
  events: [
    { selector: "NewExpression[callee.name='CustomEvent']", message: 'UI-002: no CustomEvent here. Raise a callback; an organism emits the event with useEmit.' },
    { selector: "CallExpression[callee.property.name='dispatchEvent']", message: 'UI-002: no dispatchEvent here. Raise a callback; an organism emits the event with useEmit.' },
  ],
  io: [
    { selector: "MemberExpression[property.name='call'][object.name='server'], MemberExpression[property.name='call'][object.property.name='server']", message: 'UI-004: no server.call in components. Emit an event; the UI flow calls the server through its port.' },
  ],
  style: [
    { selector: "JSXAttribute[name.name='style']", message: 'UI-007: no inline style. Use Tailwind theme classes (tokens).' },
    { selector: `Literal[value=${COLOUR_LITERAL}]`, message: 'UI-007: no colour literal. Use a token class (bg-primary, text-muted-foreground, ...).' },
    { selector: `TemplateElement[value.raw=${COLOUR_LITERAL}]`, message: 'UI-007: no colour literal. Use a token class (bg-primary, text-muted-foreground, ...).' },
  ],
};

/** Flat-config entries for eslint.config.js: one per layer, so no entry overrides another. */
export function eslintLayerConfigs() {
  return LAYERS.map((layer) => {
    const globals = [
      ...(layer.checks.includes('io') ? IO_GLOBALS.map((name) => ({ name, message: 'UI-004: no network I/O here. Read through a hook in src/hooks/, write by emitting an event.' })) : []),
      ...(layer.checks.includes('browser-free') ? BROWSER_GLOBALS.map((name) => ({ name, message: 'UIF-001: flows code is browser-free. Reach the browser through a port on `unsafe` (dom, nav, server, cache).' })) : []),
    ];
    const syntax = layer.checks.flatMap((check) => SYNTAX[check] ?? []);
    const base = `src/${layer.dir}/**/*.{ts,tsx}`;

    return {
      name: `layers/${layer.name}`,
      files: layer.stories === 'only' ? [`src/${layer.dir}/**/*.stories.{ts,tsx}`] : [base],
      ...(layer.stories === 'exclude' ? { ignores: ['**/*.stories.{ts,tsx}'] } : {}),
      rules: {
        '@typescript-eslint/no-restricted-imports': ['error', {
          paths: layer.imports.flatMap((entry) => (entry.exact ?? []).map((name) => ({ name, message: `${entry.rule}: ${entry.message}`, allowTypeImports: true }))),
          patterns: layer.imports.filter((entry) => entry.patterns.length).map((entry) => ({
            group: entry.patterns,
            ...(entry.names ? { importNames: entry.names } : {}),
            message: `${entry.rule}: ${entry.message}`,
            allowTypeImports: true,
          })),
        }],
        ...(globals.length ? { 'no-restricted-globals': ['error', ...globals] } : {}),
        ...(syntax.length ? { 'no-restricted-syntax': ['error', ...syntax] } : {}),
      },
    };
  });
}
