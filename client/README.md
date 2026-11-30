# client

React + Vite + TypeScript SPA with Tailwind, shadcn/ui, Redux Toolkit, TanStack Query,
react-i18next (en/he with RTL), Firebase auth, and Capacitor for iOS/Android.

- **Rules (mandatory)**: [AGENTS.md](./AGENTS.md)
- **Architecture**: [ARCHITECTURE.md](./ARCHITECTURE.md) — UI flows, events, ports, scoping, layers,
  the UI ratchet, Storybook, tokens
- **Agent quick reference**: [CLAUDE.md](./CLAUDE.md)
- **Recipes**: [../docs/recipes/](../docs/recipes/)

## Quick start

```bash
npm install
cp .env.example .env    # fill in the VITE_FIREBASE_* values
npm run dev             # http://localhost:8080
```

The dev server talks to the API on `http://localhost:3000/api`. Start the server too, or run both
from the repo root with `npm run dev`.

Without Firebase configured the app still builds and runs — the login screen explains what is
missing instead of failing.

## Architecture

Components follow **atomic design**:

```
atoms ← molecules ← organisms ← templates ← pages
```

Dependencies point strictly downward. An upward import means the component is in the wrong layer.

Behaviour lives in **UI flows**. An organism raises a DOM event (`flows:note.submit`); the dom
trigger runs the flow in `src/flows/`; its actions reach the store, the query cache and the server
through typed ports. Components never call the server.

State has one home per kind: server data in TanStack Query, the status of every flow run in the
`flows` slice (`useFlowStatus`), the auth session in `AuthProvider`, cross-cutting client state in
Redux, everything else in the component.

Colours, fonts, spacing and radius come from **design tokens** (`src/tokens/tokens.json`: a plain,
neutral set with one light theme), generated into CSS variables and the Tailwind config with
`npm run tokens`. Replace the values with your own brand.

All of it is enforced: `npm run lint` (layer boundaries) and `npm test` (the UI ratchet, every
story, the event contract, contrast). Details in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on :8080 |
| `npm test` | Vitest, offline: units, UI ratchet, stories, contracts, tokens |
| `npm run lint` / `npm run typecheck` | ESLint (0 errors, 0 warnings) / `tsc --noEmit` |
| `npm run build` | build to `dist/` |
| `npm run storybook` | Storybook on :6006 |
| `npm run build-storybook` | static Storybook in `storybook-static/` (not committed) |
| `npm run events` / `events:check` | generate / verify the event map from the UI flows |
| `npm run tokens` / `tokens:check` | generate / verify the token CSS and Tailwind extension |
| `npm run size` | gzip budget of the UI-flows runtime chunk |

## Storybook

Every atom, molecule and organism has a story next to it. Stories use in-memory fakes only
(`src/storybook/`): no server, no Firebase. A panel under each story lists the `flows:*` events it
emitted, and the toolbar switches the language. `npm test` runs every story, with its play
function, in jsdom.

## Mobile

The native projects are not checked in. Create them once:

```bash
npx cap add android
npx cap add ios
```

Set `appId` / `appName` in [capacitor.config.ts](./capacitor.config.ts) **before** that — the id is
baked into the generated projects.

Then, from the repo root:

```bash
npm run mobile -- android          # dev API
npm run mobile -- ios --prod       # prod API
```

Native builds must point at an absolute API host (localhost means the device itself) — set the
real hosts in `getApiBaseUrl()` in [src/infra/env.ts](./src/infra/env.ts), or set
`VITE_API_BASE_URL`.

## Production

```bash
npm run build:prod    # emits into dist/; the root `npm run build` copies it to ../server/dist/spa
```

The server then serves the SPA and the API from one origin, so there is no CORS hop in production.

## Adding a feature

Follow the recipes in [../docs/recipes/](../docs/recipes/):

- [Add a UI flow and an event](../docs/recipes/add-ui-flow-and-event.md)
- [Add a server flow with `input` / `output` and regenerate the contracts](../docs/recipes/add-server-flow-with-contracts.md)
- [Add a component at the right layer, with a story](../docs/recipes/add-component-with-story.md)
- [Use your own brand: change the design tokens](../docs/recipes/use-your-own-brand.md)

Every user-visible string goes in `src/i18n/locales/en.json` and `he.json`.
