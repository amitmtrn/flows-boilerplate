import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { NoteCard } from '@/components/molecules/NoteCard';
import { note } from '@/storybook/fixtures';

const meta = {
  title: 'Molecules/NoteCard',
  component: NoteCard,
  args: { note: note(), onEdit: fn(), onDelete: fn(), onToggleArchive: fn() },
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof NoteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Archive' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Delete' }));
    await expect(args.onEdit).toHaveBeenCalledWith(args.note);
    await expect(args.onToggleArchive).toHaveBeenCalledWith(args.note);
    await expect(args.onDelete).toHaveBeenCalledWith(args.note);
  },
};

export const Archived: Story = { args: { note: note({ archived: true }) } };
export const TitleOnly: Story = { args: { note: note({ body: '', tags: [] }) } };
export const Busy: Story = { args: { isBusy: true } };
/** `reveal`: the card scrolls into view and takes focus in an effect after render, once. */
export const Revealed: Story = {
  args: { reveal: true, onRevealed: fn() },
  play: async ({ args, canvas }) => {
    const card = canvas.getByText(args.note.title).closest('[tabindex="-1"]');
    await expect(card).toHaveFocus();
    await expect(args.onRevealed).toHaveBeenCalledTimes(1);
  },
};

export const Pending: Story = { args: { pending: true, note: note({ body: '' }) } };
