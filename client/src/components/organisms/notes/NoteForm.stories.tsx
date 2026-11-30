import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { NoteForm } from '@/components/organisms/notes/NoteForm';
import { note } from '@/storybook/fixtures';
import { capturedFlowEvents } from '@/storybook/flowEvents';
import { flowStatusChanged } from '@/store/slices/flowsSlice';

const run = { event: 'note.submit', flowId: 'note/submit_note', runId: 'run-1', error: null };

const meta = {
  title: 'Organisms/Notes/NoteForm',
  component: NoteForm,
  args: { onCancel: fn() },
  decorators: [(Story) => <div className="max-w-2xl"><Story /></div>],
} satisfies Meta<typeof NoteForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Saving raises the COMMAND `flows:note.submit` (see the events panel under the form). */
export const New: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Title'), ' Groceries ');
    await userEvent.type(canvas.getByLabelText('Body'), 'Oat milk');
    await userEvent.type(canvas.getByLabelText('Tags'), 'home, weekly,, home');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(capturedFlowEvents(canvasElement)).toEqual([
      { name: 'note.submit', detail: { title: 'Groceries', body: 'Oat milk', tags: ['home', 'weekly'] } },
    ]));
  },
};

/** Editing sends the note's id, so the flow saves that note instead of creating one. */
export const Edit: Story = {
  args: { note: note() },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByLabelText('Title')).toHaveValue('Groceries');
    await userEvent.clear(canvas.getByLabelText('Title'));
    await userEvent.type(canvas.getByLabelText('Title'), 'Shopping');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(capturedFlowEvents(canvasElement)).toEqual([
      { name: 'note.submit', detail: { id: 'n1', title: 'Shopping', body: 'Oat milk, rye bread, two lemons.', tags: ['home', 'weekly'] } },
    ]));

    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

/** An empty title is stopped by the form: no event is raised. */
export const Invalid: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Give the note a title');
    await expect(capturedFlowEvents(canvasElement)).toEqual([]);
  },
};

/** The pending state is read from the `flows` slice (the dom trigger writes it in the app). */
export const Saving: Story = {
  args: { note: note() },
  parameters: { app: { store: [flowStatusChanged({ ...run, status: 'running' })] } },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('button', { name: /Saving…/ })).toBeDisabled();
    await expect(canvas.getByLabelText('Title')).toBeDisabled();
    await expect(capturedFlowEvents(canvasElement)).toEqual([]);
  },
};

export const Failed: Story = {
  parameters: { app: { store: [flowStatusChanged({ ...run, status: 'error', error: { name: 'Error', message: 'The server did not answer.', code: null } })] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The server did not answer.');
  },
};
