# Recipes

Step-by-step recipes for the changes that cross a package boundary or touch several rules at once.
The rules themselves are in [`server/ARCHITECTURE.md`](../../server/ARCHITECTURE.md) and
[`client/ARCHITECTURE.md`](../../client/ARCHITECTURE.md). Server-only recipes (add an action, a
port, a model, a HOA, an interval trigger) are in [`server/docs/recipes.md`](../../server/docs/recipes.md).

| Recipe | You want to |
|---|---|
| [Add a UI flow and an event](./add-ui-flow-and-event.md) | make a component do something: emit a command, run a UI flow |
| [Add a server flow with `input` / `output`](./add-server-flow-with-contracts.md) | add an endpoint the client can call with full types |
| [Add a long-running job with SSE](./add-long-running-job-with-sse.md) | start slow work, answer 202, show progress |
| [Add a component at the right layer, with a story](./add-component-with-story.md) | add UI without breaking the layers |
| [Change a design token](./change-design-token.md) | change or add a colour |

After any recipe, from the repo root:

```bash
npm test                    # server Jest, then client Vitest (offline; no database needed)
npm run typecheck
npm run lint                # 0 errors, 0 warnings
npm run build
npm run contracts:check && npm run events:check && npm run tokens:check
```

Run tests without a database configured: `env -u MONGODB_URI -u MONGODB_DB npm test`.
