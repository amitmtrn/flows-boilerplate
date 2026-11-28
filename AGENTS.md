# AGENTS.md

Rules for AI agents (and humans) working in this monorepo. Read the file for the package you touch
before writing code; the rules are MANDATORY.

| Package | Rules |
|---|---|
| `server/` | [server/AGENTS.md](./server/AGENTS.md) (quick reference) and [server/ARCHITECTURE.md](./server/ARCHITECTURE.md) (source of truth, mirrored to `server/.cursorrules`) |
| `client/` | [client/AGENTS.md](./client/AGENTS.md) |
| migrating an older project | [MIGRATING.md](./MIGRATING.md) |

Server in one paragraph: `src/` holds `flows/`, `actions/`, `lib/`, `infra/`, `triggers/`, `types/`
and nothing else. Actions are sealed: they value-import only `@lib/*`. Side effects reach them as
frozen ports on `unsafe` (`new Flows({ ports })`). `lib/` is pure. Mutation only through declared
`unsafe.state`. Retry, timeout, fallback, guard are HOAs from `@codeinkit/flows-hoa` in the flow
array. `new HttpTrigger(flows, {}, …)`: the unsafe given to HttpTrigger must be `{}`.

Before you finish a server change: `npm test`, `npm run typecheck` and `npm run build` must pass
(from the repo root: `npm test`, `npm run typecheck`, `npm run build`).

Never commit secrets; credentials come from the environment (see `server/.env.example`).
