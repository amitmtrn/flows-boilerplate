import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { NoteForm } from '@/components/organisms/notes/NoteForm';
import { note } from '@/storybook/fixtures';

const meta = {
  title: 'Organisms/Notes/NoteForm',
  component: NoteForm,
  args: { onSubmit: fn(), onCancel: fn() },
  decorators: [(Story) => <div className="max-w-2xl"><Story /></div>],
} satisfies Meta<typeof NoteForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const New: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Title'), ' Groceries ');
    await userEvent.type(canvas.getByLabelText('Tags'), 'home, weekly,');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(args.onSubmit).toHaveBeenCalledWith({ title: 'Groceries', body: '', tags: ['home', 'weekly'] }));
  },
};

export const Edit: Story = {
  args: { note: note() },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Title')).toHaveValue('Groceries');
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

/** An empty title does not submit. */
export const Invalid: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(canvas.getAllByText('Title')).toHaveLength(2));
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const Submitting: Story = { args: { note: note(), isSubmitting: true } };
