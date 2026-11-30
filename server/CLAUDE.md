# CLAUDE.md — server

The rules for agents working in this package are in **[AGENTS.md](./AGENTS.md)** (quick reference
and decision checklist) and **[ARCHITECTURE.md](./ARCHITECTURE.md)** (the single source of truth,
mirrored to `.cursorrules`). **Read both before writing any flow or action.**

Quick facts:

- `src/` has six folders: `flows/`, `actions/` (sealed, `@lib/*` imports only), `lib/` (pure),
  `infra/` (side effects, built into frozen **ports**), `triggers/`, `types/`.
- I/O reaches actions only through `unsafe` ports: `models`, `firebase`, `log`, `clock`, `ids`,
  `config`, `db`, `idempotency`. Mutable per-request values go on `unsafe.state`, declared
  in the flow's FLOW MAP.
- A flow may export zod `input` / `output` schemas next to `triggers` and `default`. They are the
  client contract: after changing a schema or a trigger run `npm run contracts` and commit
  `client/src/infra/contracts.gen.ts`.
- Repeatable writes use `withIdempotency` (see `note/create_note`).
- `new Flows({ ports })` and `new HttpTrigger(flows, {}, …)`: the unsafe given to HttpTrigger must
  be `{}`.
- Commands: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run contracts`,
  `npm run contracts:check`. `npm test`, `npm run typecheck` and `npm run build` must pass before
  you finish.
- Reference flows: [`src/flows/note/create_note.ts`](src/flows/note/create_note.ts) (`input` /
  `output`, idempotency), [`src/flows/note/update_note.ts`](src/flows/note/update_note.ts) (one
  `input` object: route `id` plus body). Recipes: [`docs/recipes.md`](docs/recipes.md).
