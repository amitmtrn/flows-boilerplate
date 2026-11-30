# Add a component at the right layer, with a story

Rules: [`client/AGENTS.md`](../../client/AGENTS.md) sections 1 to 3 and 8,
[`client/ARCHITECTURE.md`](../../client/ARCHITECTURE.md) sections 9 to 11.

## 1. Look before you write

Search the tree for a component that already does most of it (`*Card`, `*Row`, `*Dialog`,
`*State`). Add a prop or a variant instead of a copy.

## 2. Pick the layer

| Question | Layer | Folder |
|---|---|---|
| Emits a `flows:*` event, reads the store, a query, the auth session, or holds feature logic? | organism | `client/src/components/organisms/<feature>/` |
| Lays out a whole route (slots, structure)? | template | `client/src/components/templates/` |
| Composes atoms, with only local UI state and callbacks? | molecule | `client/src/components/molecules/` |
| A primitive with no app dependencies? | atom | `client/src/components/atoms/` |

When unsure, classify UP. For a shadcn primitive: `npx shadcn@latest add <name>` (it lands in atoms).

What each layer may not do is enforced. The fastest feedback is `npm run lint`:

- atoms, molecules: no store, queries, `hooks/`, contexts, events.
- organisms: no `fetch`, `infra/*`, API client, `server.call`.
- templates: no events, store, navigation.
- all: no upward import, no hex colour, no inline `style`.

## 3. Write the component

```tsx
// client/src/components/molecules/StatusChip.tsx
import { cn } from '@/lib/utils';

interface StatusChipProps {
  label: string;
  tone: 'neutral' | 'accent' | 'danger';
}

const tones = {
  neutral: 'bg-secondary text-secondary-foreground',
  accent: 'bg-primary text-primary-foreground',
  danger: 'bg-destructive text-destructive-foreground',
} as const;

/** Molecule: presentational. The label arrives translated. */
export function StatusChip({ label, tone }: StatusChipProps) {
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>{label}</span>;
}
```

- Named export, PascalCase file, `@/` imports, Tailwind + `cn()`.
- Colours are token classes only, by their shadcn names (`bg-primary`, `text-muted-foreground`).
  Pair a fill with its own `-foreground`: those pairs are contrast-tested.
- Every user-visible string is an i18n key (`en.json` and `he.json`) or arrives as a prop.
- RTL: logical utilities (`ms-`, `pe-`, `text-start`).

## 4. Write the story, next to it

```tsx
// client/src/components/molecules/StatusChip.stories.tsx
import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusChip } from '@/components/molecules/StatusChip';

const meta = {
  title: 'Molecules/StatusChip',
  component: StatusChip,
  args: { label: 'Draft', tone: 'neutral' },
} satisfies Meta<typeof StatusChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};
export const Accent: Story = { args: { tone: 'accent', label: 'New' } };
export const Danger: Story = { args: { tone: 'danger', label: 'Failed' } };
```

A component in atoms, molecules or organisms without a story fails `npm test` (UI-008).

For an **organism**, the global decorators give it a fresh store, a QueryClient, a router, a fake
auth session and i18n. Describe its world in `parameters.app`, and assert what it emits:

```tsx
// NoteList.stories.tsx: the organism's world
export const WithPendingNote: Story = {
  parameters: { app: {
    route: '/notes',
    api: { 'GET notes': [note()] },                             // the in-memory server (src/storybook/fakeApi.ts)
    store: [pendingAdded({ tempId: 'key-1', id: null, title: 'Being saved', tags: [] })],
  } },
};

// NoteForm.stories.tsx: what the organism emits
export const New: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Title'), 'Groceries');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(capturedFlowEvents(canvasElement)).toEqual([
      { name: 'note.submit', detail: { title: 'Groceries', body: '', tags: [] } },
    ]));
  },
};
```

- `PENDING` as a handler keeps a query loading; `new ApiError(500, 'boom')` makes it fail.
- Stories never import `infra/*`, `providers/*`, `config/*` or flows (UI-004).
- Callbacks: `args: { onSave: fn() }` from `storybook/test`, then `expect(args.onSave).toHaveBeenCalled()`.

## 5. Look at it and check

```bash
npm --prefix client run storybook          # http://localhost:6006, switch the language in the toolbar
npm --prefix client run lint
npm --prefix client test                   # runs the story (and its play function) in jsdom, and the UI ratchet
npm --prefix client run build-storybook
```

The `flows:*` events a story emits are listed in a panel under it and in the Actions panel.
