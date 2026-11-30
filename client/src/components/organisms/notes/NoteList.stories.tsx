import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { Toaster } from '@/components/atoms/sonner';
import { NoteList } from '@/components/organisms/notes/NoteList';
import { ApiError, PENDING, fakeApiCalls, type FakeRequest } from '@/storybook/fakeApi';
import { note } from '@/storybook/fixtures';
import { pendingAdded, revealRequested } from '@/store/slices/noteUiSlice';

const notes = [
  note({ _id: 'n1', title: 'Groceries' }),
  note({ _id: 'n2', title: 'Reading list', body: 'The Left Hand of Darkness', tags: [] }),
];

/** The in-memory server of these stories: a list, and writes that answer like the real flows. */
const api = {
  'GET notes': notes,
  'PUT notes/*': (request: FakeRequest) => ({ ...notes[0], ...(request.body as object) }),
  'DELETE notes/*': (request: FakeRequest) => ({ _id: request.path.split('/')[1], deleted: true }),
};

const meta = {
  title: 'Organisms/Notes/NoteList',
  component: NoteList,
  parameters: { app: { route: '/notes', api } },
  render: (args) => <><NoteList {...args} /><Toaster /></>,
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof NoteList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Groceries')).toBeInTheDocument();
    await expect(canvas.getByText('Reading list')).toBeInTheDocument();
  },
};

/** Deleting asks first; confirming sends ONE delete to the (fake) server. */
export const DeleteFlow: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click((await canvas.findAllByRole('button', { name: 'Delete' }))[0]!);
    await userEvent.click(await body.findByRole('button', { name: 'Delete', hidden: false }));

    await waitFor(() => expect(fakeApiCalls().filter((call) => call.method === 'DELETE')).toEqual([
      expect.objectContaining({ method: 'DELETE', path: 'notes/n1' }),
    ]));
  },
};

export const ArchiveFlow: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: 'Archive' }))[0]!);

    await waitFor(() => expect(fakeApiCalls()).toContainEqual(
      expect.objectContaining({ method: 'PUT', path: 'notes/n1', body: { archived: true } }),
    ));
  },
};

/** A new note is being saved: `note/submit_note` put an optimistic card in the store. */
export const WithPendingNote: Story = {
  parameters: { app: { route: '/notes', api, store: [pendingAdded({ tempId: 'key-1', id: null, title: 'Being saved', tags: ['new'] })] } },
  play: async ({ canvas }) => {
    const card = (await canvas.findByText('Being saved')).closest('[aria-busy="true"]');
    await expect(card).not.toBeNull();
    await expect(canvas.getByText('Groceries')).toBeInTheDocument();
  },
};

/** An existing note is being saved: its card is busy until the flow ends. */
export const WithNoteBeingSaved: Story = {
  parameters: { app: { route: '/notes', api, store: [pendingAdded({ tempId: 'key-2', id: 'n1', title: 'Groceries', tags: [] })] } },
  play: async ({ canvas }) => {
    await canvas.findByText('Groceries');
    const [first, second] = canvas.getAllByRole('button', { name: 'Edit' });
    await expect(first).toBeDisabled();
    await expect(second).toBeEnabled();
  },
};

/**
 * A note was just created: `note/reveal_note` recorded its id in the store. The card takes focus
 * in the render that shows it (no waiting), and only that card.
 */
export const RevealsCreatedNote: Story = {
  parameters: { app: { route: '/notes', api, store: [revealRequested('n2')] } },
  play: async ({ canvas }) => {
    const card = (await canvas.findByText('Reading list')).closest('[tabindex="-1"]');
    await waitFor(() => expect(card).toHaveFocus());
    await expect(canvas.getByText('Groceries').closest('[tabindex="-1"]')).not.toHaveFocus();
  },
};

export const Empty: Story = {
  parameters: { app: { route: '/notes', api: { 'GET notes': [] } } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('No notes yet')).toBeInTheDocument();
  },
};

export const EmptyArchive: Story = {
  args: { archived: true },
  parameters: { app: { route: '/notes/archived', api: { 'GET notes': [] } } },
};

export const Loading: Story = { parameters: { app: { route: '/notes', api: { 'GET notes': PENDING } } } };

export const LoadFailed: Story = {
  parameters: { app: { route: '/notes', api: { 'GET notes': new ApiError(500, 'boom') } } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not load notes')).toBeInTheDocument();
  },
};
