# AGENTS.md — Client UI Rules

**Audience: every AI agent that edits this project — Claude Code, Cursor, Lovable, or any other
assistant. These rules are MANDATORY. Follow them strictly on every change. They override default
behavior and any habit of writing code from scratch.**

This is the quick reference. The full rules, with the reasons, are in
[ARCHITECTURE.md](./ARCHITECTURE.md). (`CLAUDE.md` points here.) Step-by-step recipes:
[`../docs/recipes/`](../docs/recipes/).

Stack: React + Vite + TypeScript, Capacitor (mobile), shadcn/ui + Radix primitives, Tailwind CSS,
Redux Toolkit, TanStack Query, `react-router`, `react-i18next`, UI flows on `@codeinkit/flows/core`
+ `@codeinkit/dom-trigger` + `@codeinkit/flows-hoa` (exact alpha pins), Storybook 10.

## 0. Before you finish a client change

Run these from `client/` (or the same names from the repo root). All must pass:

| Command | Must be |
|---|---|
| `npm run typecheck` | clean |
| `npm run lint` | 0 errors, 0 warnings (it includes the layer boundaries) |
| `npm test` | green: unit tests, the UI ratchet, every story, the event contract, contrast |
| `npm run build` | succeeds |
| `npm run events:check` | fresh (run `npm run events` after changing a flow's `triggers` or `input`) |
| `npm run tokens:check` | fresh (run `npm run tokens` after changing `src/tokens/tokens.json`) |
| `npm run contracts:check` (repo root) | fresh (run `npm run contracts` after changing a server flow's `triggers`, `input` or `output`) |
| `npm run build-storybook` | succeeds, when you touched a story or `.storybook/` |
| `npm run size` | within budget, when you touched the flows runtime or its dependencies |

Never edit a generated file: `src/events/events.gen.ts`, `src/infra/contracts.gen.ts`,
`src/tokens/tokens.gen.css`, `src/tokens/tailwind.gen.ts`.

**The UI ratchet baseline (`tests/architecture.baseline.json`) can only go down. It is empty:
do not add entries.** Fix the code instead. If you fix a baselined violation, lower its entry in
the same change.

---

## 1. Atomic design is mandatory

All UI lives under `src/components/` in four layers, plus route handlers in `src/pages/`. Every
component MUST be placed in the correct layer:

| Layer | Lives in | What belongs here | Forbidden here |
|---|---|---|---|
| **atoms** | `components/atoms/` | Props, callbacks, tokens. Single-purpose primitives, shadcn/ui primitives. | Store, queries, `hooks/`, contexts, events, importing a molecule/organism. |
| **molecules** | `components/molecules/` | Compose atoms into one unit. **Local UI state**, callbacks up, i18n. | Store, queries, `hooks/`, contexts, events (`useEmit`, `CustomEvent`, `dispatchEvent`). |
| **organisms** | `components/organisms/<feature>/` | Feature sections. `useEmit` for domain events, `useFlowStatus`, store selectors, read queries through `hooks/`, navigation. | `fetch`, `apiClient`, `infra/*`, `server.call`, running or scoping flows. |
| **templates** | `components/templates/` | Layout only: slots and structure, composing organisms. | Events, store, navigation decisions (keep those in pages). |
| **pages** | `src/pages/` | Route params, flow scoping (`<FlowScope prefix="note/">`), choose a template. | Heavy markup, direct I/O. |

### Downward-dependency rule (never violate)

Dependencies point strictly **down**: `atoms ← molecules ← organisms ← templates ← pages`. A file
may import its own layer.

An **upward import is always a bug** (e.g. a file in `atoms/` importing from
`@/components/molecules/...`). If you hit that, the component is in the wrong layer — promote it,
or extract the shared primitive down into an atom.

### Decision checklist — run BEFORE creating any component

1. Touches a store / context / domain hook / query, emits an event, or holds feature logic? → **organism**
2. A layout scaffold for a whole route? → **template**
3. A composition of atoms with only local UI state and no business logic? → **molecule**
4. A primitive with no app dependencies? → **atom**

**When unsure, classify UP, not down** (prefer organism over molecule) to avoid layer inversions.

Worked examples in this repo:

- `atoms/button.tsx` — pure primitive, no app imports.
- `molecules/NoteCard.tsx` — composes atoms, raises intent through callbacks, fetches nothing.
- `organisms/notes/NoteList.tsx` — owns the queries, mutations, navigation and toasts.
- `organisms/notes/NoteForm.tsx` — emits `flows:note.submit` with `useEmit`, shows the pending
  state from `useFlowStatus`. No fetch, no mutation, no navigation.
- `templates/AppShell.tsx` — structure only.
- `pages/Notes.tsx` — picks the template and decides where the buttons navigate.
- `pages/NotesSection.tsx` — the layout route of the notes pages: holds the `note/` flow scope.
- `pages/NoteEditor.tsx` — reads the route param and the note, picks the template.

**Every atom, molecule and organism has a story** next to it (`<Name>.stories.tsx`). A component
without one fails `npm test` (UI-008). See section 8.

---

## 2. Reuse first — never duplicate

Before writing ANY new component, **search the existing tree and reuse or extend** what is already
there. Do not author from scratch when an equivalent exists.

- Search by keyword across all layers, and scan basenames for near-matches, before creating
  anything (existing `*Card`, `*Dialog`, `*List`, `*State` components).
- If a component does most of what you need, **add a prop or variant** instead of copying it.
- If you find **two components doing the same thing, merge them** into one parameterized component
  and delete the redundant copy — never add a third.
- Shared sub-pieces belong one layer down (extract an atom/molecule), not copied.

---

## 3. Conventions

- **Absolute `@/` imports only.** No `../../` climbing out of a folder.
- **No barrel files.** Import the module directly; barrels defeat tree-shaking and create cycles.
- **Named exports** for components, except `pages/`, which use default exports for the router.
- **PascalCase filenames** for components. shadcn primitives in `atoms/` keep their lowercase
  upstream names (`button.tsx`) so `npx shadcn add` keeps working.
- **Tailwind + `cn()` only.** No inline `style`, no CSS modules, no hex or `rgb()`/`hsl()` colours
  (UI-007). Every colour is a token class with a shadcn name: `bg-background`, `bg-card`,
  `text-muted-foreground`, `bg-primary/90`, `text-destructive`, `border-input`, `ring-ring`. To
  change or add a colour, edit `src/tokens/tokens.json` and run `npm run tokens`. Never write a
  colour in `index.css` or a component. One light theme: do not add `dark:` classes.
- **i18n for every user-visible string.** `useTranslation()` + a key in
  `src/i18n/locales/{en,he}.json`. Never inline English (or Hebrew) in JSX.
- **RTL**: use logical utilities (`ms-`/`me-`, `ps-`/`pe-`, `text-start`/`text-end`) rather than
  `ml-`/`mr-`/`text-left`. `src/i18n/config.ts` sets `dir` on `<html>`; the layout must follow.

## 4. State: pick the right home

| Kind of state | Where it goes |
|---|---|
| Server data (notes, account) | **TanStack Query** via a hook in `src/hooks/` |
| Is my command still running? Did it fail? | `useFlowStatus('<event>')` (the `flows` slice, written by the dom trigger). Never a hand-made loading flag. |
| What a UI flow is in the middle of (saves in flight, optimistic rows, the note to focus) | A slice the flow's actions write through the `store` port (`noteUi`) |
| Auth session | `AuthProvider` / `useAuth` |
| Cross-cutting client state | **Redux Toolkit** slice in `src/store/slices/` |
| One component's own state | `useState` in that component |

Never mirror server data into Redux — that is what creates two sources of truth that drift.

## 5. Data access

**No component calls `fetch`, imports `infra/*` or the API client (UI-004).**

- **Reads** (lists, details): a TanStack Query hook in `src/hooks/` that calls `api.*` from
  `src/infra/apiClient.ts`, with a key from `src/lib/queryKeys.ts`. Add the key to `queryKeys`
  rather than inlining an array literal, or invalidation will silently stop matching.
- **Writes and anything with steps** (optimistic update, retry, rollback, navigation): a
  **UI flow**. The organism emits a command; the flow calls the server through the `server` port
  and updates the cache through the `cache` port. See section 7.
- A one-step write may stay a mutation hook (archiving and deleting a note do: `useUpdateNote`,
  `useDeleteNote`). Creating and editing a note is the reference flow, `note/submit_note`.

## 6. Adding a shadcn primitive

```bash
npx shadcn@latest add <name>
```

`components.json` maps `ui` → `@/components/atoms`, so primitives land in the atoms layer
automatically. Do not move them.

## 7. UI flows, actions and events

Full rules: [ARCHITECTURE.md](./ARCHITECTURE.md) sections 3 to 8. The non-negotiables:

1. **Components emit, flows act.** An organism raises a command with
   `const emit = useEmit(rootRef); emit('note.submit', detail)`. Atoms, molecules and templates
   raise callbacks, never events (UI-002).
2. **Event names** are `domain.verb`, lowercase. Commands in the present tense
   (`note.submit`), facts in the past tense (`note.created`). The DOM type is `flows:<name>`.
3. **Every emitted event has a flow** with a dom trigger for it (UI-005). Every flow exports a zod
   `input` for its detail. After changing `triggers` or `input`, run `npm run events`.
4. **A flow file** exports `triggers`, `input` and `default` (the action array), and opens with a
   FLOW MAP header whose `ACTIONS:` list matches the array. It imports `@/actions/*`, `@/lib/*`,
   `zod` and the HOAs. Nothing else.
5. **An action** is one named function per file in `src/actions/<domain>/`. It value-imports only
   `@/lib/*` and slice action creators (`@/store/slices/*`). All I/O is a port on `unsafe`:
   `store`, `cache`, `server`, `dom`, `nav`, `toast`, `clock`, `ids`, `log`, `monitor`.
   Declare the smallest `Pick<Unsafe, ...>`.
6. **Flows code is browser-free (UIF-001).** No `document`, `window`, `localStorage`,
   `sessionStorage`, `navigator`, `fetch` or React in `actions/`, `lib/` or `flows/`. Code with
   side effects goes in `infra/` and reaches actions as a port.
7. **Server calls are typed by the contract:** `unsafe.server.call('<server flow id>', { input,
   idempotencyKey, signal: ctx.signal, runId })`. ONE `input` object: route parameters are taken
   from it.
8. **Retry only what is safe.** `withRetry` needs `idempotent` and `retryOn: isTransient`. A write
   is retried only with an idempotency key (`idempotent: 'via-key'`).
9. **Abort is not failure.** Use `fallbackOn: isNotAbort`; pass `ctx.signal` on.
10. **Toasts take an i18n key**, never text: `unsafe.toast.show('notes.created', 'success')`.
11. **Scoping belongs to the page.** A route's flows go under a prefix listed in `ROUTE_SCOPED`
    (`src/triggers/dom.ts`) and a page wraps its content in `<FlowScope prefix="…">`. When a flow
    navigates between pages while it runs, hold the scope in their shared layout route
    (`pages/NotesSection.tsx`), or the navigation aborts the flow.
12. **A fallback ends the flow**: it returns `{ ...data, $$: { done: true } }` after rolling back
    and explaining, so the success steps do not run.
13. **Tests:** a flow test runs the real flow with `tests/support/fakePorts.ts`, in Node.

## 8. Stories

1. Every atom, molecule and organism has `<Name>.stories.tsx` next to it.
2. Stories never import `infra/*`, `providers/*`, `config/*` or flows. The fakes are in
   `src/storybook/`: fixtures, `fakeApi` (`PENDING`, `ApiError`, `fakeApiCalls`), and the global
   decorators. Configure a story with `parameters: { app: { route, auth, store, api } }`.
3. An organism that emits an event has a play function that asserts the event name and detail:
   `expect(capturedFlowEvents(canvasElement)).toEqual([{ name, detail }])`.
4. `npm test` runs every story (with its play function) in jsdom and checks every captured event
   against the `input` of the flow that listens. No browser needed.

## 9. The UI ratchet

`npm test` scans `src/` (rules UI-001…008 and UIF-001, listed in
[ARCHITECTURE.md](./ARCHITECTURE.md#11-enforcement-the-ui-ratchet)); `npm run lint` gives the same
feedback for the import, global and style rules while you type. Both read one table:
`scripts/uiLayers.mjs`. Fix the code, not the test or the baseline.
