# AGENTS.md — Client UI Rules

**Audience: every AI agent that edits this project — Claude Code, Cursor, Lovable, or any other
assistant. These rules are MANDATORY. Follow them strictly on every change. They override default
behavior and any habit of writing code from scratch.**

This is the single source of truth for UI structure. (`CLAUDE.md` points here.)

Stack: React + Vite + TypeScript, Capacitor (mobile), shadcn/ui + Radix primitives, Tailwind CSS,
Redux Toolkit, TanStack Query, `react-router`, `react-i18next`.

---

## 1. Atomic design is mandatory

All UI lives under `src/components/` in four layers, plus route handlers in `src/pages/`. Every
component MUST be placed in the correct layer:

| Layer | Lives in | What belongs here | Forbidden here |
|---|---|---|---|
| **atoms** | `components/atoms/` | Single-purpose primitives: buttons, inputs, icons, typography, layout primitives, pure visual effects, shadcn/ui primitives. | Stores, contexts, domain hooks, data fetching, business logic, importing a molecule/organism. |
| **molecules** | `components/molecules/` | Small reusable compositions of atoms forming one unit (card + text + button, a field group, a small modal). May hold **local UI state**. | Feature/business logic, store/context access, data fetching. |
| **organisms** | `components/organisms/<feature>/` | Feature-specific composed sections. May use hooks, stores, contexts, queries and business logic (lists, panels, wizards, route guards). Feature-namespaced subfolders are the norm. | — |
| **templates** | `components/templates/` | Page-level layout scaffolds composing organisms; define page structure. | Routing/navigation decisions (keep those in pages). |
| **pages** | `src/pages/` | Route handlers that render templates and decide navigation. | Heavy markup — delegate to a template. |

### Downward-dependency rule (never violate)

Dependencies point strictly **down**: `atoms ← molecules ← organisms ← templates ← pages`.

An **upward import is always a bug** (e.g. a file in `atoms/` importing from
`@/components/molecules/...`). If you hit that, the component is in the wrong layer — promote it,
or extract the shared primitive down into an atom.

### Decision checklist — run BEFORE creating any component

1. Touches a store / context / domain hook / query, or holds feature logic? → **organism**
2. A layout scaffold for a whole route? → **template**
3. A composition of atoms with only local UI state and no business logic? → **molecule**
4. A primitive with no app dependencies? → **atom**

**When unsure, classify UP, not down** (prefer organism over molecule) to avoid layer inversions.

Worked examples in this repo:

- `atoms/button.tsx` — pure primitive, no app imports.
- `molecules/NoteCard.tsx` — composes atoms, raises intent through callbacks, fetches nothing.
- `organisms/notes/NoteList.tsx` — owns the queries, mutations, navigation and toasts.
- `templates/AppShell.tsx` — structure only.
- `pages/Notes.tsx` — picks the template and decides where the buttons navigate.

---

## 2. Reuse first — never duplicate

Before writing ANY new component, **search the existing tree and reuse or extend** what is already
there. Do not author from scratch when an equivalent exists.

- Search by keyword across all layers, and scan basenames for near-matches, before creating
  anything (existing `*Card`, `*Dialog`, `*List`, `*State` components).
- If a component does most of what you need, **add a prop or variant** instead of copying it.
- If you find **two components doing the same thing, merge them** into one parameterized component
  and delete the redundant copy — never add a third.
- Shared sub-pieces belong one layer down (extract an atom/molecule), not copied.

---

## 3. Conventions

- **Absolute `@/` imports only.** No `../../` climbing out of a folder.
- **No barrel files.** Import the module directly; barrels defeat tree-shaking and create cycles.
- **Named exports** for components, except `pages/`, which use default exports for the router.
- **PascalCase filenames** for components. shadcn primitives in `atoms/` keep their lowercase
  upstream names (`button.tsx`) so `npx shadcn add` keeps working.
- **Tailwind + `cn()` only.** No inline `style` objects, no CSS modules, no hard-coded hex colours
  — every colour comes from the tokens in `src/index.css`.
- **i18n for every user-visible string.** `useTranslation()` + a key in
  `src/i18n/locales/{en,he}.json`. Never inline English (or Hebrew) in JSX.
- **RTL**: use logical utilities (`ms-`/`me-`, `ps-`/`pe-`, `text-start`/`text-end`) rather than
  `ml-`/`mr-`/`text-left`. `src/i18n/config.ts` sets `dir` on `<html>`; the layout must follow.

## 4. State: pick the right home

| Kind of state | Where it goes |
|---|---|
| Server data (notes, account) | **TanStack Query** via a hook in `src/hooks/` |
| Auth session | `AuthProvider` / `useAuth` |
| Cross-cutting client state | **Redux Toolkit** slice in `src/store/slices/` |
| One component's own state | `useState` in that component |

Never mirror server data into Redux — that is what creates two sources of truth that drift.

## 5. Data access

**No component calls `fetch` directly.** All API traffic goes through `src/lib/apiClient.ts`,
which attaches the Firebase token, retries once on 401, and unwraps the server's
`{ result, success }` envelope.

New endpoint → add a hook in `src/hooks/` using `api.*` and a key from `src/lib/queryKeys.ts`.
Add the key to `queryKeys` rather than inlining an array literal, or invalidation will silently
stop matching.

## 6. Adding a shadcn primitive

```bash
npx shadcn@latest add <name>
```

`components.json` maps `ui` → `@/components/atoms`, so primitives land in the atoms layer
automatically. Do not move them.
