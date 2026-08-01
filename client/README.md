# client

React + Vite + TypeScript SPA with Tailwind, shadcn/ui, Redux Toolkit, TanStack Query,
react-i18next (en/he with RTL), Firebase auth, and Capacitor for iOS/Android.

- **UI rules (mandatory)**: [AGENTS.md](./AGENTS.md)
- **Agent quick reference**: [CLAUDE.md](./CLAUDE.md)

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

Components follow **atomic design**, enforced by [AGENTS.md](./AGENTS.md):

```
atoms ← molecules ← organisms ← templates ← pages
```

Dependencies point strictly downward. An upward import means the component is in the wrong layer.

State has one home per kind: server data in TanStack Query, the auth session in `AuthProvider`,
cross-cutting client state in Redux, everything else in the component.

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
real hosts in `getApiBaseUrl()` in [src/lib/config.ts](./src/lib/config.ts), or set
`VITE_API_BASE_URL`.

## Production

```bash
npm run build:prod    # emits into ../server/static
```

The server then serves the SPA and the API from one origin, so there is no CORS hop in production.

## Adding a feature

1. Add the endpoint on the server.
2. Mirror its response shape in `src/types/`.
3. Add a query key to `src/lib/queryKeys.ts` and a hook to `src/hooks/`.
4. Build the UI bottom-up — atom, molecule, organism — then wire a page.
5. Add every string to `src/i18n/locales/en.json` and `he.json`.
