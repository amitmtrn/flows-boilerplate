# AGENTS.md

Rules for AI agents (and humans) working in this monorepo. Read the file for the package you touch
before writing code; the rules are MANDATORY.

| Package | Rules |
|---|---|
| `server/` | [server/AGENTS.md](./server/AGENTS.md) (quick reference) and [server/ARCHITECTURE.md](./server/ARCHITECTURE.md) (source of truth, mirrored to `server/.cursorrules`) |
| `client/` | [client/AGENTS.md](./client/AGENTS.md) (quick reference) and [client/ARCHITECTURE.md](./client/ARCHITECTURE.md) (source of truth) |
| a change that crosses both | [docs/recipes/](./docs/recipes/) (step-by-step) |
| migrating an older project | [MIGRATING.md](./MIGRATING.md) |
| Skuld comments in flows and actions | [docs/skuld-comments.md](./docs/skuld-comments.md) (DRAFT spec, not yet enforced) |

Server in one paragraph: `src/` holds `flows/`, `actions/`, `lib/`, `infra/`, `triggers/`, `types/`
and nothing else. Actions are sealed: they value-import only `@lib/*`. Side effects reach them as
frozen ports on `unsafe` (`new Flows({ ports })`). `lib/` is pure. Mutation only through declared
`unsafe.state`. Retry, timeout, fallback, guard, idempotency are HOAs from `@codeinkit/flows-hoa` in
the flow array. A flow may export zod `input` / `output`: they validate, shape the response and are
the client contract. A write a client may retry is wrapped with `withIdempotency`.
`new HttpTrigger(flows, {}, …)`: the unsafe given to HttpTrigger must be `{}`.

Client in one paragraph: components sit in atomic layers (`atoms ← molecules ← organisms ←
templates ← pages`) and imports point down only. Components emit, flows act: an organism raises a
`flows:domain.verb` DOM event with `useEmit`; a UI flow in `src/flows/` runs actions whose I/O is a
port on `unsafe` (`store`, `cache`, `server`, `dom`, …). No `fetch`, `infra/*` or API client in a
component; no `document`, `window`, storage, `fetch` or React in `actions/`, `lib/`, `flows/`.
Every atom, molecule and organism has a story. Colours are design tokens (`src/tokens/tokens.json`):
no hex, no inline `style`. The reference example on both sides is the notes feature:
`client/src/flows/note/submit_note.ts` calls `server/src/flows/note/create_note.ts`.

## Before you finish

From the repo root. Unset the database variables for test runs: tests are offline.

| Command | Must be | When |
|---|---|---|
| `env -u MONGODB_URI -u MONGODB_DB npm test` | green (server Jest, then client Vitest) | always |
| `npm run typecheck` | clean | always |
| `npm run build` | succeeds | always |
| `npm run lint` | 0 errors, 0 warnings | client change |
| `npm run contracts:check` | fresh | a server flow's `triggers`, `input` or `output` changed (run `npm run contracts`) |
| `npm run events:check` | fresh | a client flow's `triggers` or `input` changed (run `npm run events`) |
| `npm run tokens:check` | fresh | `client/src/tokens/tokens.json` changed (run `npm run tokens`) |
| `npm run build-storybook` | succeeds | a story or `.storybook/` changed |
| `npm run size` | within budget | the UI-flows runtime or its dependencies changed |

## The two ratchets

- **Server**: `server/tests/architecture.test.ts` scans `server/src` (ARCH-001…008). No baseline:
  zero violations.
- **Client**: `client/tests/architecture.test.ts` scans `client/src` (UI-001…008, UIF-001) against
  `client/tests/architecture.baseline.json`. The baseline can only go down and is empty. Do not
  add entries; if you fix a baselined violation, lower its entry in the same change.

Fix the code, not the test. If a rule must change, change it on purpose in the package's
ARCHITECTURE.md and in its checker together.

## Generated files: never edit by hand

`client/src/infra/contracts.gen.ts`, `client/src/events/events.gen.ts`,
`client/src/tokens/tokens.gen.css`, `client/src/tokens/tailwind.gen.ts`.

## Secrets

Never commit secrets; credentials come from the environment (see `server/.env.example`). Never read
or print `.env` files.
