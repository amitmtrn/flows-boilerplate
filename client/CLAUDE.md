# CLAUDE.md — client

The mandatory rules for this package are in **[AGENTS.md](./AGENTS.md)** (quick reference, read by
every agent) and **[ARCHITECTURE.md](./ARCHITECTURE.md)** (the full rules: UI flows, events, ports,
scoping, layers, the UI ratchet, Storybook, tokens). Recipes: [`../docs/recipes/`](../docs/recipes/).

**Read AGENTS.md and follow it strictly on every client change.** In short:

- **Atomic design is mandatory**: `atoms ← molecules ← organisms ← templates ← pages`; imports
  point down only. Every atom, molecule and organism has a story next to it.
- **Components emit, flows act**: organisms raise `flows:domain.verb` events with `useEmit`; UI
  flows (`src/flows/`) run actions (`src/actions/`) whose I/O is a port on `unsafe`.
- **No I/O in components**: no `fetch`, no `infra/*`, no API client. Reads go through a hook in
  `src/hooks/`; writes with steps are a UI flow.
- **Flows code is browser-free**: no `document`, `window`, storage, `fetch` or React in
  `actions/`, `lib/`, `flows/`.
- **Tokens only**: no hex colours, no inline `style`. Colours come from `src/tokens/tokens.json`
  (a neutral set, one light theme: replace the values with your brand, `npm run tokens`).
- **Conventions**: absolute `@/` imports, no barrel files, named exports (except pages),
  Tailwind + `cn()`, i18n for every string, logical properties for RTL.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on :8080 |
| `npm run build` | build to `dist/` |
| `npm run build:prod` | production build into `dist/` (the root `npm run build` copies it to `server/dist/spa`, what production serves) |
| `npm run lint` | eslint, including the layer boundaries. Must stay at 0 errors, 0 warnings |
| `npm run typecheck` | `tsc --noEmit` (app and tests) |
| `npm test` | vitest: units, the UI ratchet, every story, event contract, contrast. Offline |
| `npm run events` / `events:check` | generate / verify `src/events/events.gen.ts` |
| `npm run tokens` / `tokens:check` | generate / verify `src/tokens/tokens.gen.css` and `tailwind.gen.ts` |
| `npm run storybook` / `build-storybook` | Storybook dev server on :6006 / static build |
| `npm run size` | gzip budget of the UI-flows runtime chunk |
| `npm run build:mobile:dev` | web build with the native API host |
| `npm run cap:sync:android` | sync into the native project |

`npm run contracts` / `contracts:check` (server flows → `src/infra/contracts.gen.ts`) run from the
repo root or from `server/`. Mobile from the repo root: `npm run mobile -- android`.

## Where things are

```
src/
  components/atoms|molecules|organisms|templates/   see AGENTS.md (stories sit next to components)
  pages/            route handlers
  flows/            UI flows (triggers, input, action array)
  actions/          UI actions: I/O only through `unsafe` ports
  infra/            ports, authFetch, apiClient, queryClient, env, appStorage, contracts.gen.ts
  triggers/         dom.ts (the dom trigger), FlowScope.tsx
  events/           events.gen.ts (generated), the typed emitter
  hooks/            useEmit, useFlowStatus, useFlowEvent, useAuth, useNotes
  lib/              pure: note, flowErrors, isTransient, serverFlowError, queryKeys, storageKeys, config, utils
  store/            Redux Toolkit slices + typed hooks
  tokens/           tokens.json + generated css / tailwind extension
  storybook/        decorators, fakeApi, fixtures
  config/firebase   Firebase client SDK, VITE_FIREBASE_* driven
  contexts/, providers/, i18n/, types/
.storybook/         Storybook config
scripts/            uiLayers.mjs (the layer table), tokens.mjs, size.mjs
tests/              architecture.test.ts (+ baseline), stories/, tokens/, flows/, actions/, ...
```

## Gotchas

- `src/types/note.ts` takes `Note` from the server contract (`contracts.gen.ts`); `account.ts`
  mirrors the server's `AccountResponse` by hand. Change one, change the other.
- Dates arrive as ISO **strings**, not `Date` — the server JSON-serializes everything.
- Capacitor plugins must be `await import(...)`ed inside an `isMobile()` guard, so web builds never
  pull native shims in.
- `getApiBaseUrl()` (`src/infra/env.ts`) returns an absolute host on native (localhost means the
  device there) and an origin-relative `/api` on production web.
- The dom trigger is started once in `main.tsx`, outside React. Do not start it in a component.
- The reference UI flow is `src/flows/note/submit_note.ts`; its scope (`note/`) is held by the
  layout route `pages/NotesSection.tsx`, because the flow navigates while it runs.
- In stories and story tests `@/infra/apiClient` is replaced by `src/storybook/fakeApi.ts`.
