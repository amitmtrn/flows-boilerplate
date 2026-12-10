# Skuld comments spec (draft v0.1)

> **DRAFT, not yet enforced.** Nothing in this spec is checked or required by this repo yet. The rules in
> [`server/ARCHITECTURE.md`](../server/ARCHITECTURE.md) and [`client/ARCHITECTURE.md`](../client/ARCHITECTURE.md)
> (including the FLOW MAP header and ARCH-007) still apply unchanged. Paths below such as `server/src/infra/scanner/`
> and `web/src/` refer to the Skuld repo (amitmtrn/skuldai.com), not to this boilerplate.

Status: DRAFT for Amit's review. Research and spec only: no code changed for it.
Written: Wed 9 Dec 2026, Israel time. Repo read: amitmtrn/skuldai.com, origin/main `456d151` (read-only clone, detached checkout).
Asked by Amit (2026-12-09 16:59, Israel time): "I want to define comments in code that would be visualize in skuld, action descriptions, inputs, outputs etc. do deep research to figure out a spec for skuld comments in code that would make it more readable."

---

## 0. In short

1. **Syntax:** plain TSDoc (the standard `/** */` block above a declaration), plus 7 custom tags declared in a `tsdoc.json`. Nothing new to learn for editors, TypeDoc or eslint-plugin-tsdoc.
2. **One required thing:** a one-sentence summary (max 140 chars) on every flow and every action a flow lists. Everything else is optional and only worth writing where the code cannot say it.
3. **Types are the structure, comments are the meaning.** Skuld derives inputs, outputs, errors and effects from code (ports in `Pick<Unsafe, …>`, returned keys, `errorResult(...)` calls, zod `input`/`output`). A tag only adds words to a fact Skuld already found, and a tag naming a fact that is gone is "stale". So nothing is written twice.
4. **Checks warn, never block** (like the why rules): DOC-001..007, labels info or warn, plus a "Comment not updated" mark in change diffs. The agent loop is the same as for whys: `get_change`/`explain_change` answer with what is missing, the agent fills it, nothing is refused.
5. **Rollout:** D0 fix a parser bug (wrapped step notes are cut today), D1 data model, D2 DOC rules, D3 web UI, D4 image/guide/agent loop, D5 migrate Skuld's own code domain by domain. Each PR stops for your merge OK.

---

## 1. How Skuld gets descriptions today (cited)

| What | Where it comes from | Structured? | Files |
|---|---|---|---|
| Flow "What it does" | The first block comment of the flow file. Box-drawing frame removed, route line + prose joined, cut at 1,500 chars (`SUM_MAX`). Stored as `SkuldFlow.sum`. | Free text | `server/src/infra/scanner/scan.ts` (`parseFlowMap`, L61-110), `server/src/types/skuld.ts` |
| Step description (the "does" text) | A bullet under `ACTIONS:` in that comment: `• name  text` (two or more spaces). Stored as `x` on the step. Only the first line of a wrapped bullet is kept. | Free text, one line | `scan.ts` L88-95 and L176-178; `SkuldStep.x` |
| Where it shows | Drawer "What it does" and step `d-desc`; flow caption and knot tooltip; the change guide ("does", capped 200 chars); MCP `get_map` (flow `summary`) | - | `web/src/components/Inspector.tsx` L175/212, `Stage.tsx` L195/344, `server/src/infra/changeImage/guide.ts` L49-50, `actions/mcp/mapInfo.ts` L231 |
| Triggers (route, method, event) | `export const triggers` | Structured | `scan.ts`, `SkuldTrigger` |
| Step order, wrappers (retry, timeout, fallback) | The `export default [...]` array and HOA calls | Structured | `scan.ts`, `SkuldStep`, `hoa` |
| Flow input/output | zod `export const input/output` in the flow file (guide template `server-flow.ts.tmpl`; Skuld's own web flows have `input`, its server flows do not). `npm run contracts` turns them into `contracts.gen.ts`. Skuld's scanner does not read them. | Structured, no descriptions yet | `web/src/flows/**`, `server/src/infra/guide/content/templates/` |
| Action inputs/outputs/errors/effects | Nowhere as data. The action's own JSDoc is not parsed; it is only shown as raw text inside the code excerpt ("with its leading JSDoc"). Ports used are in the `Pick<Unsafe, …>` type; reach/port facts exist in `reach.ts` and rule facts (FLOW-007/008/011/016) in `rulesFacts.ts`. | Code facts exist, no text | `server/src/infra/code/excerpt.ts`, `scanner/reach.ts`, `scanner/rulesFacts.ts` |
| Header consistency check | ARCH-007 / FLOW-013: `ACTIONS:` bullets must match the array in names and order; `STATE:` keys must be written | Checked | vendored `archCheck.ts.txt` L327-360, `docs/flow-rules.md` |
| Why a step changed | `explain_change` `steps[]` (kind + why, 20-300 chars) | Structured | `server/src/infra/explanations/validate.ts` L20-41 |

What I found by counting (quick scripts over origin/main, heuristics, not a scanner run):
- Server flows: 54 files, 47 with a FLOW MAP header, 122 `ACTIONS:` bullets, about 16 whose text wraps to a second line. Web flows: 9 files, 20 bullets, about 14 wrap. Skuld keeps only the first line of those, so some step notes end mid-sentence (e.g. `web/src/flows/function/leave_stack.ts`: "store: the function views of the drawer and"). This is a bug worth fixing first (D0).
- Server actions: 121 exported functions, 63 with a JSDoc; web actions: 52 exported, 42 with one. Zero use `@param`, `@returns`, `@throws` or `@example` anywhere in server, web or monitor source. Existing comments are free prose (e.g. `requireUser` lists its 401/403/503 in prose lines).
- The box frame is fragile: the fixed-width `║ … ║` breaks when a line is longer than the box (e.g. `flows/runs/post_run_propose.ts`: the prose line overruns the frame), and every wrapped line must be re-aligned by hand.
- The boilerplate's own scaffold writes a plain `FLOW MAP: id` block, not the box (`server/src/infra/guide/scaffold.ts` `flowMap()` L194), so both styles exist already.
- Skuld's own repo has no ESLint (no lint scripts in the package.json files). The self-scan test (`server/tests/selfScan.test.ts`) has a baseline of 0 findings, so any new rule that warns would fail it until the code is migrated.

---

## 2. Prior art: what each does well or badly for us

| System | Does well | Bad or risky for Skuld | What we take |
|---|---|---|---|
| **JSDoc** | Every editor understands it | Types in comments ({string}) duplicate TypeScript; tag meaning varies by tool | No types in tags. eslint-plugin-jsdoc rules `no-types`, `informative-docs` ("at least one word not already in the code"), `match-description` as models for our checks |
| **TSDoc** (tsdoc.org) | A real grammar: block, modifier and inline tags; everything before the first block tag is the "summary"; tag groups Core / Extended / Discretionary; `tsdoc.json` declares custom tags and can `extends` a shared file; `@throws`: one block per exception type; eslint-plugin-tsdoc validates syntax | `@param a.b` (dotted names) is not allowed (open RFC microsoft/tsdoc#19), so it cannot describe the keys of the single `data` object every flow action takes; strict about unescaped `{ } @ <` in prose | **Base syntax.** Custom block tags for keys/errors/effects (their content is free text, so the dotted-name problem does not apply) |
| **API Extractor / TypeDoc** | Release tags (@public/@beta/@alpha/@internal), a checked-in API report so API changes show in the PR diff, unknown tags warn, custom tags through `tsdoc.json` | Package-API centric | The "doc change shows in the PR diff" idea: our change image already is that surface |
| **Python docstrings** (Google, NumPy) | Named sections Args/Returns/Raises; Google's guide says Raises documents the contract, not every raise (misuse errors are left out on purpose); NumPy: Parameters with types and "optional", Notes for background | Section text drifts from code; no checker by default | `@error` lists the **guaranteed** answers only; an undocumented derived error is "info", not "missing" |
| **Rustdoc** | First paragraph = summary reused in overviews (keep to one line); order: short sentence, detail, example; sections # Errors # Panics # Safety # Examples; examples are compiled as tests so they cannot rot; types are not repeated in prose | Needs a compiler to enforce | Summary rule; sections only when they add information; do not restate types |
| **Go doc** | No tags at all: a sentence starting with the name; `Deprecated:` paragraph recognised by tools; every exported name documented | Nothing structured to show in a UI | Deprecation convention; summary = first sentence |
| **Elixir** @moduledoc/@doc | First paragraph concise (used for the sidebar summary); metadata (`since`, `group`); doctests; `@doc false` hides | - | Keep metadata small; a way to hide notes (`@privateRemarks`) |
| **OpenAPI** | `summary` (short) vs `description` (CommonMark); description per parameter and per response status; `example(s)`; schemas reused by reference | Separate YAML drifts from code | Summary/description split; per-status text = our `@error` and `@returns` list; schema text lives once, in the schema |
| **zod** `.describe()` / `.meta()` | Text sits on the field; zod 4 turns it into JSON Schema `description`; the same text reaches MCP/OpenAPI | Easy to leave out | Field meaning for flow `input`/`output` lives in `.describe()` (one home, feeds contracts and MCP) |
| **Temporal / Inngest** | Temporal: activities are plain named functions; runtime `staticSummary` (200 bytes) and `staticDetails` (20 KB, markdown) in the UI. Inngest: every step has a stable ID shown in the run trace | No doc-comment convention that I found in either | Evidence that "short summary + longer details, with hard size limits" is the norm; stable names |
| **Backstage / Structurizr** | Typed fields next to the thing: `description`, `owner`, lifecycle, tags, links; Structurizr elements take (name, description, technology) | Separate files drift; Skuld already derives the architecture from code | `@owner` as an optional field; default from CODEOWNERS |
| **MCP tool schemas** | `description` + `inputSchema` (+ optional `outputSchema`, `annotations`, which clients must treat as untrusted) are what a model reads to use a tool | - | Readable summaries double as agent-facing context via `get_map`; repo text is untrusted input |
| **Linters** | eslint-plugin-tsdoc (syntax), eslint-plugin-jsdoc (require/check rules), API Extractor (missing release tag) | Skuld's own repo has no ESLint | Our checks run inside Skuld (DOC rules), so they work for any project, with or without ESLint |

Sources are listed at the end.

---

## 3. The spec

### 3.1 Principles

1. **Types are the structure, comments are the meaning.** Never write what a type, a zod schema, a trigger or the array already says.
2. **One fact, one home.** See 3.4.
3. **Summary first, the rest on demand.** A reader (or a knot tooltip) gets one sentence; details sit behind the drawer.
4. **Comments say what the code does and what must stay true. They never say why it changed.** That is the `explain_change` why (3.8).
5. **Advisory only.** Same as findings and whys: labels, never a gate.
6. **Repo text is untrusted.** Escaped and capped before it reaches a page, image, PR body or agent (3.10).
7. **Ask the agent for words, never for structure.** Skuld derives the skeleton; the agent writes the sentences (3.9).

### 3.2 Syntax and where it sits

TSDoc blocks (`/** … */`) directly above the declaration. First paragraph = summary. Tags after it, one per line, continuation lines indented by two spaces. Braces, `@` and `<` in prose go in backticks (TSDoc rule).

| Where | What | Notes |
|---|---|---|
| **Flow file** | The file's leading block comment (the one Skuld already reads). Summary, optional `@remarks`, the `ACTIONS:` list, optional `STATE:` list, `@see`, `@owner`, `@deprecated` | Do not write the route or event: Skuld derives it from `triggers`. The box frame is deprecated for new files but parsed forever. `ACTIONS:`/`STATE:` stay in the existing bullet form so ARCH-007 keeps working with no boilerplate change. |
| **Action** (exported function a flow lists, or a flow-local function in the array) | TSDoc block on the function | The default step description for every flow that uses it |
| **Per-flow step note** | The `ACTIONS:` bullet text in the flow | Optional override. No bullet text means the action's summary is shown |
| **Port member** (`infra/unsafe.ts`, the `Ports` interface) | TSDoc block on the member: summary, `@throws`, later `@mutates` | An action's `@effect` line may stay empty: Skuld shows the port member's own summary |
| **Helper** (`actions/lib/**`, exported function reached by a flow) | TSDoc with real `@param`/`@returns`/`@throws` | Normal TSDoc; real parameters, so no custom tags needed |
| **Schema field** (flow `input`/`output`, zod) | `.describe('…')` on the field | One home for field meaning; ≤ 80 chars |
| **Non-flow file** | First sentence of the file's leading comment | Shown beside the agent's what/why for 0-flow changes (A2 `files[]`) |

Skuld reads the comments with the TypeScript compiler API it already uses (no new dependency). Projects add `tsdoc.json` (custom tags below, `extends` TypeDoc's) only for editor and ESLint happiness; Skuld does not need it.

### 3.3 Tag set

Required: **summary**. Everything else optional.

| Tag | Form | On | Meaning and derived check | Shown in |
|---|---|---|---|---|
| summary | first paragraph, 1 sentence, ≤ 140 chars, third-person verb | flow, action; port member and exported helper (info if missing) | **Required** (DOC-001, warn for flow/action) | knot tooltip, drawer headline, guide, image, `get_map` |
| `@remarks` | TSDoc block, ≤ 600 chars | all | Detail, rules, edge cases, durable constraints | drawer "More", function view |
| `@reads <key> - <text>` | custom, repeat | action | Data it needs. Key is `data.params.id` or `state.account`. Checked against the keys the body reads | drawer Inputs |
| `@writes <key> - <text>` | custom, repeat | action | Keys it adds to the flow data or `unsafe.state`. Checked against returned keys and state writes | drawer Outputs |
| `@returns` | TSDoc; markdown list `- 200: …` for HTTP-ending actions | terminal action, helper | What the caller gets when the action ends the flow | drawer Outputs ("Answers") |
| `@error <status> <code> - <text>` | custom, repeat | action | A **returned** error that ends the flow (`errorResult(401,'unauthorized')`). Guaranteed answers only | drawer Errors, image chip |
| `@throws {Type}` | TSDoc, repeat | action, helper | A **thrown** exception (the HOA-retried transient ones, `HttpError`) | drawer Errors |
| `@effect <port.method> - <text>` | custom, repeat | action | A call out of the sandbox (`unsafe.<port>.<method>`, `fetch`, `fs`). Text optional: the port's own summary is shown when empty | drawer Effects, image chip |
| `@idempotency <text>` | custom | action with a mutating effect | Whether repeating is safe and the key (cross-checks FLOW-016 facts) | drawer Effects |
| `@example` | TSDoc, ≤ 12 lines | all | A sample of `data` in/out. Not executed in v1 | function view, guide |
| `@see` | TSDoc + `{@link}` | all | Related action/flow/doc; the link must resolve (info if not) | drawer "See also" |
| `@deprecated <text>` | TSDoc | all | Says what to use instead; a flow still listing it gets DOC-007 | chip on knot and drawer |
| `@owner <login or team>` | custom | flow | Optional. Default from CODEOWNERS; do not write both | flow drawer |
| `@privateRemarks` | TSDoc | all | Notes for maintainers and agents; Skuld never shows it (it is still in the raw code) | nowhere |
| `@mutates` | custom modifier | port member (phase D6) | Marks a port method as writing; replaces the verb-prefix guess of FLOW-016 | rules |

Declared in `tsdoc.json`: `@reads @writes @error @effect @idempotency @owner` as block tags and `@mutates` as a modifier tag.

### 3.4 One fact, one home (no duplicates)

| Fact | Its home | How Skuld gets it | What a comment adds |
|---|---|---|---|
| Route, method, event, concurrency | `triggers` | derived | nothing (do not write it) |
| Step order, wrappers | the default array + HOAs | derived | nothing |
| Flow input/output fields and limits | zod `input`/`output` | read from the AST | field meaning via `.describe()` |
| Field meaning of a TS type | member doc on the type | TS API | - |
| Ports an action uses | `Pick<Unsafe, …>` and `unsafe.p.m` calls | derived | the sentence for this action's use |
| Data keys read / written | body (property reads on `data`, returned object keys, `unsafe.state.k =`) | derived (syntactic) | the meaning of each key |
| Returned/thrown errors | `errorResult(...)`, `throw new HttpError(...)` literals | derived | when it happens |
| What the step does, durable rules | doc comment | parsed | this is the comment's job |
| Why this PR changed it | `explain_change` `steps[]` | stored per head sha | n/a (never in comments) |

Precedence when two texts exist for one key: the action's `@reads/@writes` line wins (it is about this action's use), then the type or `.describe()` text, then nothing. If the tag only repeats the type text, DOC-005 says so (the "informative-docs" idea).

Where the scanner cannot tell (spread of an unknown object, a helper that builds the returned keys, dynamic keys), the fact is "unknown": no missing/stale finding, ever. Precision over recall.

### 3.5 Where each field shows

| Field | Flows map | Step drawer | Flow drawer | Function view | Guide (MCP + web) | Change image / guide |
|---|---|---|---|---|---|---|
| summary | knot tooltip (full sentence); flow caption | headline under the name | "What it does" | doc card above the code | `get_map` summary per flow **and action** | the "does" text on each step line (wrapped, never cut with "…") |
| `@remarks` | - | "More" (collapsed) | under summary | doc card | - | - |
| `@reads` / `@writes` / `@returns` | - | Inputs / Outputs tables (derived facts without text shown muted: "not described") | flow Input/Output from zod | param/return rows | scaffold skeleton | only when the step's contract changed: one line "inputs/outputs: …" |
| `@error` / `@throws` | madder dot only if the action can return an error (already derived) | Errors list | list of all errors in the flow | rows | - | error chip when the set changed |
| `@effect` / `@idempotency` | small mark on knots that write | Effects list | - | rows | - | effect chip when the set changed |
| `@example` | - | collapsed | - | collapsed block | recipes | - |
| `@see` | - | links | links | links | - | - |
| `@deprecated` | chip | notice | notice | notice | - | chip |
| `@owner` | - | - | line | - | - | - |
| status: missing / stale | - | per-row muted or "no longer in the code" | same | same | `get_change` doc status | "docs: stale" / "docs: missing" on a changed step (info, one chip) |

Image budget: **one line per knot for the doc (summary) and one for the why**. Tags never go on the image except one chip when a derived fact changed. Because limits are enforced when the comment is written (3.6), the renderer never needs to cut text: it wraps. (This keeps Amit's rule that images never cut text with '…'.)
Design details (marks, chips, colours) follow `docs/design.md` at implementation time: Norn Thread vocabulary, tokens only, light and dark, reduced motion, overflow audit states.

### 3.6 Length and style

| Item | Limit |
|---|---|
| Summary | 1 sentence, ≤ 140 chars (warn above 160). Starts with a verb ("Loads…", "Ends the flow with…") |
| `@remarks` | ≤ 600 chars, ≤ 6 lines |
| Each tag line | ≤ 120 chars; wrap with a 2-space indent |
| Count per action | ≤ 8 each of `@reads/@writes/@error/@effect` (more than that: the action does too much, split it) |
| `@example` | ≤ 12 lines |
| Flow summary | ≤ 200 chars; flow `@remarks` ≤ 1,000 |
| `.describe()` | ≤ 80 chars |
| What Skuld ingests | doc block ≤ 4 KB per declaration, ≤ 400 KB per report; over that it is cut and marked |

Precedent for limits: Temporal's UI summary is 200 bytes with 20 KB details; Rust and Elixir keep the first paragraph to one line because tools reuse it.

Style rules:
1. Say **what** and **for whom**, not **how** (the code says how).
2. Do not repeat what a tag, trigger, type or schema already says (route, status codes, types).
3. Present tense, no change history: no "now", "no longer", "previously", "fixed", "added", PR numbers. That is a why.
4. Names in backticks. Braces, `@` and `<` only inside backticks.
5. Env var and secret **names** only, never values (as `requireUser` already does).
6. No TODO/TBD/placeholder text (a skeleton line left unfilled is flagged).
7. English, one fact per tag line.

**Good and bad, on real Skuld code** (the "before" texts are real; the "after" texts are my proposal):

Action with errors in prose. Real `actions/auth/requireUser.ts` today:

```ts
/**
 * requireUser: first action of every protected flow. Puts `user` on the flow data or ends the flow with
 *   401 { error: { code: 'unauthorized' } }                  no or invalid session
 *   403 { error: { code: 'csrf' } }                          state-changing request from a foreign origin
 *   503 { error: { code: 'auth_not_configured', missing } }  SKULD_SESSION_SECRET missing (names only)
 * SKULD_AUTH_DISABLED=true skips all of it with a fixed local user (refused when NODE_ENV=production).
 * The session logic lives in `infra/auth/authenticate.ts` and is reached through `unsafe.auth`.
 */
```
Problems: repeats the name; statuses are prose (no UI can list them); braces are not valid TSDoc; nothing says what is read or written.

Proposed:
```ts
/**
 * Puts the signed-in user on the flow data, or ends the flow with 401, 403 or 503.
 *
 * @remarks
 * `SKULD_AUTH_DISABLED=true` skips every check with a fixed local user (refused when
 * `NODE_ENV=production`). The session logic lives in `unsafe.auth`.
 *
 * @reads data.headers - request headers; the session cookie is read from them
 * @writes data.user - the signed-in user
 * @writes data.localUser - true when auth is disabled and the fixed local user is used
 * @writes data.userToken - the user's own GitHub OAuth token; never put in a response
 * @error 401 unauthorized - no session, or an invalid one
 * @error 403 csrf - a state-changing request from a foreign origin
 * @error 503 auth_not_configured - `SKULD_SESSION_SECRET` is missing (names only in the body)
 * @effect auth.refreshCookie - renews the session cookie on the response
 */
```

A route restated. Real `actions/projects/flows.ts#map` today: "GET /api/projects/:id/map. 200: the report, plus `timings`. 202: still loading, with the progress and the timings so far; the browser asks again. Both carry a `Server-Timing` header." The route is already in `triggers`; the statuses are buried; `id`, `ref`, `retry`, `side` are read but not named.
```ts
/**
 * Answers with the project's flow report, or 202 while the map is still loading.
 *
 * @reads data.params.id - the project id
 * @reads data.query.ref - branch or sha; default: the project's map branch, then its default branch
 * @reads data.query.retry - `1` starts a new load after a failed one
 * @reads data.query.side - which folder of a two-folder project to map
 * @returns
 * - 200: the report plus `timings` (where the load's time went)
 * - 202: `{ status: 'loading', progress, timings }`; the browser asks again
 * @effect projects.projectMap - loads or reuses the cached map of the commit
 */
```
(Both answers also carry a `Server-Timing` header: that fits in `@remarks` or is left out. The `side` and `retry` meanings are my reading of the code and need the author's check.)

Nothing to say beyond the sentence. Real `projects/flows.ts#remove` has no comment. A summary alone is complete:
```ts
/** Deletes the project of the signed-in owner and answers `{ ok: true }`. */
```

Flow header. Real `web/src/flows/function/leave_stack.ts` (boxed; the wrapped bullet is cut to its first line by Skuld today). Proposed, plain TSDoc:
```ts
/**
 * Drops the function views of a code drawer when the drawer closes.
 *
 * ACTIONS:
 *   • forgetFunctionStack   store: the function views of the drawer and the calls of its
 *                           code are dropped; answers that arrive later change nothing
 *
 * @remarks No server call. Emitted by `FunctionStack` when its code drawer closes.
 */
export const input = z.object({
  stack: z.string().min(1).describe('Id of the function stack that closed.'),
});
```
(In the real file the comment sits above the imports and `input` lower down; they are shown together here for space.)

Summary mistakes (constructed examples):
- Bad: `/** Handles the project map. */` (restates the name, says nothing).
- Bad: `/** Now also returns timings (added in #61). */` (change history; that is a why).
- Good: `/** Answers with the project's flow report, or 202 while the map is still loading. */`

### 3.7 Missing and stale checks (warn, never block)

New rules in the existing catalog (`ruleCatalog.ts`, served by `GET /api/rules` and `get_findings`). Labels are advisory; `.skuld/rules.json` (`disabled`, `ignore`, `tier: legacy`) works unchanged, and a change cannot silence its own findings (base rules apply, as today). Ids are placeholders.

| Rule | Fires when | Default label |
|---|---|---|
| DOC-001 | A flow or an action a flow lists has no summary (helpers and ports: info) | warn |
| DOC-002 | The code has derived facts (reads, writes, errors, effects) and the comment has none of that kind. One finding per action listing the kinds, not per key | info |
| DOC-003 | **Stale:** a tag names a key, status, port method or param that is no longer in the code | warn |
| DOC-004 | **Comment not updated** (diffs only): the step's behaviour class changed (contract / returns / errors / effects, from the why/impact plan) and its doc block is identical in base and head. `internal` never triggers it | info |
| DOC-005 | Style: summary over limit or more than one sentence, restates the name, change-history words, placeholder text, tag line over limit, a tag that only repeats the type text | info |
| DOC-006 | Malformed: unknown tag, bad tag shape (e.g. `@error` without a status), unresolved `@see` link | info |
| DOC-007 | A flow lists an action marked `@deprecated` | info |

Same philosophy as the why rules: a missing summary is shown ("No description" in the drawer, a count in `get_change`) and never refuses anything. **Option** if you want it stronger: let `render_change_image` refuse until every changed action has a summary, the same pattern as the forced explanation on Skuld change images. My default is warn-only for v1; switch after we see how agents behave.

Self-scan: `tests/selfScan.test.ts` has an empty baseline. Either DOC rules are left out of it until D5 migrates the code, or the baseline gets DOC entries that shrink to 0. Default: out of the baseline until D5.

Honest limit: Skuld can check that a comment names real things and covers the facts; it cannot check that the sentences are true. The UI says so ("Written in the code. Skuld checked the names, not the meaning"), like the existing agent-note label.

### 3.8 Comments vs explain_change whys

| | Skuld comment | `explain_change` why |
|---|---|---|
| Says | what the code does and what must stay true | why **this PR** changed that step |
| Tense | present | past, scoped to the change |
| Lives | next to the code, changes only when behaviour changes | per head sha, 20-300 chars |
| Shown | everywhere: map, drawer, function view, guide, image | change surfaces only |
| Checked | names/facts vs code (DOC-001..007) | coverage vs diff (missing list) |
| Never | change history, "now/no longer" | a restatement of the summary |

Flow for the agent: write or update the comment while coding, then call `explain_change`. A step line on the image reads: name · change · summary (doc) · why. DOC-004 pairs with the planned "Kind consistent" mark: `kind: refactor` but the doc tags changed is also worth a quiet note.

### 3.9 Making agents write them reliably (Claude Code, Cursor, Kiro)

What already exists and is reused: one rules source `docs/agent-rules/source.json` that generates AGENTS.md, the MCP resources `flows://agents/rules`, the `finish-pr`/`fix-findings`/`explain-why` prompts and per-agent setup; `flows_check_code` returns findings with `fix` text; `explain_change` answers with `missing`; Claude Code hooks remind (`.claude/hooks/skuld-pr.mjs`; Cursor and Kiro hooks are documented, not tested in a real session).

Proposed layers (strongest first):
1. **Skeleton from facts.** `get_change` (and a small `get_doc_skeleton { file, name }`) returns the comment with the derived tags pre-filled and empty text, e.g. `@reads data.params.id - `. The agent only writes sentences. A line left unfilled is DOC-005. Skuld stays LLM-free.
2. **Check in the loop.** `flows_check_code` and `flows_check_project` report DOC findings with a fix hint; the existing step "run it until errors is empty" stays, and DOC findings are warn/info so they do not hold the loop.
3. **Coverage loop on the change.** `explain_change` answers `docs: { actionsChanged, withSummary, missing: [{ action, facts }] }`, same shape as the why `missing`. The `explain-why` prompt grows one line: fill missing comments first. Never blocks.
4. **Rules text, once.** One short rule in `source.json` ("every action you add or change gets a Skuld comment: one-sentence summary; add tags only for facts the code shows; comments say what, never why it changed") with one good example; `npm run agent-rules` spreads it to AGENTS.md, the Cursor and Kiro snippets and the MCP resources. Keep it to about 6 lines: agents skip long rules.
5. **Scaffold.** `flows_scaffold` templates emit the comment skeleton (the `flowMap()` helper in `scaffold.ts` is the model), with a placeholder that DOC-005 flags if left.
6. **Hooks.** The stop hook's reminder text gains "comments for changed actions" (a reminder only: the docs say hooks are not a security boundary). Hooks cannot call MCP, so an optional offline `npm run docs:check` using the same scanner is the local version (D6).
7. **Limits at write time.** Length limits are lint findings, so the renderer never has to cut.

Design note, not research: I found no published study on which of these makes agents comply best. The order above is my reasoning (a verifier plus a prefilled skeleton beats prose rules); D4 should measure it on the next 10 PRs (share of changed actions with a summary, share of stale tags) before D5 starts.

### 3.10 Safety of repo text

Comments come from monitored repos (and from agents), so they are untrusted: the walkthrough's `mdText`/`mdCode` escaping applies everywhere (images, PR markdown, guide); plain text plus backtick code spans and `- ` lists only; no HTML; links only `https`; caps from 3.6; nothing is executed (`@example` is text). Secrets: the rule says names, never values; the existing "never print secrets" rules apply to the agents that write them.

---

## 4. Migration and rollout (phased PRs; each stops for your merge OK)

Claude Code writes all of it; each PR gets the usual scope line, tests passed/failed/skipped per suite, light/dark screenshots for UI, and the overflow audit.

| PR | What | Size | Notes |
|---|---|---|---|
| D0 | Parser fix: keep wrapped `ACTIONS:` lines, accept `-`/`*` bullets and a plain (unboxed) header. | S | Fixes cut-off step notes in today's UI; `RULES_VERSION` bump so cached maps rescan |
| D1 | Doc model: `doc` on flows, defs and ports (summary, tags, caps, escaping), `tsdoc.json` for the 7 tags, `get_map` carries action summaries. Data only. | M | Measure scan-time cost (not measured yet) |
| D2 | Derived facts + DOC-001..007, catalog, `get_findings`, `.skuld/rules.json` support, self-scan decision | M | Shares fingerprints (contract/returns/errors/effects) with Skuld's why/impact plan phases B1-B4; reuse if B is merged first, else a smaller first set |
| D3 | Web: step drawer (Inputs/Outputs/Errors/Effects), flow drawer, knot tooltip, function-view doc card, missing/stale rows, light and dark, overflow-audit states | M-L | After Skuld phase A2b (same drawers) |
| D4a | Change image, guide and PR markdown: doc line per knot, one change chip, "docs: stale/missing" | M | Wrap, never cut |
| D4b | Agent loop: `get_change` doc status, `explain_change` `docs` coverage and skeleton, rule in `source.json`, `flows_scaffold` templates, guide recipe, prompt line | M | Measure compliance on the next PRs |
| D5 | Migrate Skuld itself, one domain per PR (auth, projects, runs, mcp, …): box frame to plain TSDoc (codemod), add the 58 missing server and 10 missing web action comments, `tsdoc.json`; flip self-scan to include DOC rules | several S | Business logic stays in flows; these PRs only touch comments |
| D6 | Optional: zod `.describe()` into `contracts.gen.ts`, `@mutates` on ports, offline `docs:check`, upstream proposal to the flows boilerplate (plain header; ARCH-007 unchanged) | S-M | Needs your OK to touch the upstream |

Order: D0 and D1 can start now (independent of the why/impact plan). D2 and D4 want the B-phase fingerprints. D3 after A2b. No tier or pricing changes anywhere: all of it is free, and nothing touches the unpublished paid tier.

---

## 5. Open decisions for Amit (recommended default first)

| # | Decision | Recommended | Why |
|---|---|---|---|
| 1 | Syntax | TSDoc + 7 custom tags in `tsdoc.json` | Standard, editors and ESLint already understand it; no new format |
| 2 | Where the flow doc lives | Keep the file's leading comment; keep `ACTIONS:` bullets | ARCH-007 keeps working, no boilerplate change |
| 3 | Box frame | Deprecate for new files, parse forever, codemod Skuld's own in D5 | Fragile, cuts wrapped lines, noisy for TSDoc |
| 4 | What is required | Only the summary (flow, action) | Everything else is derivable or optional; avoids fluff |
| 5 | Missing/stale | Warn/info, never block; image keeps drawing | Matches the why rules. Alternative: image refuses without summaries (the forced-explanation pattern) |
| 6 | Per-flow step note | Bullet text overrides the action's summary; an empty bullet falls back to it | Same pattern as the per-flow why override |
| 7 | Tag names | `@reads @writes @error @effect @idempotency @owner @mutates` | Short, TSDoc-legal, map 1:1 to contract/returns/errors/effects |
| 8 | `@owner` | Optional, flow only; default from CODEOWNERS | One home; you asked for owner, but it is rarely needed solo |
| 9 | Limits | Summary 140, remarks 600, tag line 120, ≤ 8 per tag | Fits the image at 1200 x 1200 pages without cutting |
| 10 | Field text for flow input/output | zod `.describe()` (≤ 80 chars) | One home; feeds contracts and MCP |
| 11 | Skeleton tool | Yes, `get_doc_skeleton` (no LLM) | Highest-leverage way to get agents to comply |
| 12 | Monitored projects | Same rules, DOC labels capped at info for projects Skuld does not own | We cannot demand style from other repos |
| 13 | Self-scan | DOC rules out of the baseline until D5 | Keeps the 0-findings baseline test green |
| 14 | Rollout order | D0, D1 now; D2/D4 after B-phase fingerprints; D3 after A2b; D5 last | Avoids drawer and fingerprint collisions |

---

## 6. Risks and not verified

- Derived facts are syntactic (no type info), so dynamic cases are "unknown" and skipped. How often that happens in real projects is not measured; D2 should report it.
- Scan-time cost of parsing comments and deriving facts: not measured. D1/D2 must report it.
- TSDoc is strict about `{ } @ <`; many existing comments (e.g. `requireUser`) break it. It only matters where a project adds eslint-plugin-tsdoc; Skuld's own parser tolerates it.
- Agents can write fluff to satisfy a check. DOC-005 catches restating and placeholders, not wrong claims.
- Two things in flight touch the same areas: Skuld PR #82 (A2a) and Skuld phase A2b's drawer changes. Not touched here.
- The counts of wrapped bullets and documented actions come from quick scripts, not from Skuld's scanner.
- For Temporal and Inngest I found no doc-comment convention on the pages cited; I say "none found", not "none exist".
- Whether TSDoc's parser accepts `@returns` with a markdown list and custom tags with dotted content cleanly in eslint-plugin-tsdoc was not run; the D1 spike should lint the examples in this spec.

---

## 7. Sources

- TSDoc: tag kinds https://tsdoc.org/pages/spec/tag_kinds/ ; @throws https://tsdoc.org/pages/tags/throws/ ; tsdoc.json https://tsdoc.org/pages/packages/tsdoc-config/ ; standardization groups https://tsdoc.org/pages/spec/standardization_groups/ ; eslint-plugin-tsdoc https://tsdoc.org/pages/packages/eslint-plugin-tsdoc/ ; dotted @param RFC https://github.com/microsoft/tsdoc/issues/19 ; standard tag list https://github.com/microsoft/tsdoc/blob/main/tsdoc/src/details/StandardTags.ts
- API Extractor release tags https://api-extractor.com/pages/tsdoc/tag_public/ ; TypeDoc tags https://typedoc.org/documents/Tags.html
- eslint-plugin-jsdoc rules https://github.com/gajus/eslint-plugin-jsdoc/tree/main/docs/rules (informative-docs, no-types, match-description)
- Google Python style (docstrings, Raises) https://google.github.io/styleguide/pyguide.html ; NumPy docstring style https://numpydoc.readthedocs.io/en/latest/format.html
- Rustdoc https://doc.rust-lang.org/rustdoc/how-to-write-documentation.html ; Go doc comments https://go.dev/doc/comment ; Elixir https://hexdocs.pm/elixir/writing-documentation.html
- OpenAPI 3.1 https://spec.openapis.org/oas/v3.1.0.html ; zod metadata https://zod.dev/metadata ; zod JSON Schema https://zod.dev/json-schema
- MCP tools https://modelcontextprotocol.io/specification/2025-06-18/server/tools
- Temporal https://docs.temporal.io/activities and https://docs.temporal.io/develop/typescript/platform/enriching-ui ; Inngest https://www.inngest.com/docs/learn/inngest-steps
- Backstage descriptor https://backstage.io/docs/features/software-catalog/descriptor-format/ ; Structurizr DSL https://docs.structurizr.com/dsl/language
- In the repo (origin/main 456d151): AGENTS.md, docs/flow-rules.md, docs/explain-change.md, docs/agent-pr-workflow.md, server/CLAUDE.md, server/src/infra/scanner/scan.ts, server/src/types/skuld.ts, server/src/infra/changeImage/guide.ts, server/src/infra/code/excerpt.ts, server/src/infra/guide/scaffold.ts, web/src/components/Inspector.tsx. Plans: the why/impact plan and the function-view plan (Skuld working notes).
