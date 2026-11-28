# CLAUDE.md — server

The rules for agents working in this package are in **[AGENTS.md](./AGENTS.md)** (quick reference
and decision checklist) and **[ARCHITECTURE.md](./ARCHITECTURE.md)** (the single source of truth,
mirrored to `.cursorrules`). **Read both before writing any flow or action.**

Quick facts:

- `src/` has six folders: `flows/`, `actions/` (sealed, `@lib/*` imports only), `lib/` (pure),
  `infra/` (side effects, built into frozen **ports**), `triggers/`, `types/`.
- I/O reaches actions only through `unsafe` ports: `models`, `firebase`, `log`, `clock`, `ids`,
  `config`, `db`. Mutable per-request values go on `unsafe.state`, declared in the flow's FLOW MAP.
- `new Flows({ ports })` and `new HttpTrigger(flows, {}, …)`: the unsafe given to HttpTrigger must
  be `{}`.
- Commands: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`. All of the last three
  must pass before you finish.
- Reference flow: [`src/flows/note/create_note.ts`](src/flows/note/create_note.ts). Recipes:
  [`docs/recipes.md`](docs/recipes.md).
