# CLAUDE.md — client

The mandatory UI rules for this project live in **[AGENTS.md](./AGENTS.md)** — the single source
of truth, read by Claude Code, Cursor, Lovable, and any other agent.

**Read AGENTS.md and follow it strictly on every UI change.** In short:

- **Atomic design is mandatory**: place every component in the correct layer
  (`atoms ← molecules ← organisms ← templates ← pages`); dependencies point strictly down — no
  upward imports.
- **Reuse first, never duplicate**: search the component tree and reuse or extend before writing
  anything new; merge duplicates into one parameterized component.
- **Conventions**: absolute `@/` imports only, no barrel files, named exports (except pages),
  PascalCase filenames, Tailwind + `cn()` only, i18n for every string, logical properties for RTL.
- **Data**: never call `fetch` in a component — go through `src/lib/apiClient.ts` and a hook in
  `src/hooks/`, keyed from `src/lib/queryKeys.ts`.

See [AGENTS.md](./AGENTS.md) for the full rules, the per-layer table, and the decision checklist.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on :8080 |
| `npm run build` | build to `dist/` |
| `npm run build:prod` | build into `../server/static` (what production serves) |
| `npm run lint` | eslint — must stay clean |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build:mobile:dev` | web build with the native API host |
| `npm run cap:sync:android` | sync into the native project |

Mobile from the repo root: `npm run mobile -- android`.

## Where things are

```
src/
  components/atoms|molecules|organisms|templates/   see AGENTS.md
  pages/            route handlers
  hooks/            useAuth, useNotes (TanStack Query)
  lib/              apiClient, config, queryClient, queryKeys, storageKeys, utils
  config/firebase   Firebase client SDK, VITE_FIREBASE_* driven
  contexts/         context objects (no components)
  providers/        the provider components
  store/            Redux Toolkit slices + typed hooks
  i18n/             config + en/he locales
  types/            mirrors of the server's response shapes
```

## Gotchas

- `src/types/*.ts` mirror the server's `*Response` interfaces. Change one, change the other.
- Dates arrive as ISO **strings**, not `Date` — the server JSON-serializes everything.
- Capacitor plugins must be `await import(...)`ed inside an `isMobile()` guard, so web builds never
  pull native shims in.
- `getApiBaseUrl()` returns an absolute host on native (localhost means the device there) and an
  origin-relative `/api` on production web.
