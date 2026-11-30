import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Input } from '@/components/atoms/input';

const meta = {
  title: 'Atoms/Input',
  component: Input,
  args: { 'aria-label': 'Title', placeholder: 'Note title', onChange: fn() },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Title'), 'Hi');
    await expect(args.onChange).toHaveBeenCalledTimes(2);
    await expect(canvas.getByLabelText('Title')).toHaveValue('Hi');
  },
};

export const Date: Story = { args: { type: 'date', 'aria-label': 'Date', defaultValue: '2030-01-15' } };
export const Number: Story = { args: { type: 'number', 'aria-label': 'Guests', defaultValue: 2, min: 1, max: 20 } };
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Read only' } };
