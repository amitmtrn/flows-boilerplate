import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Progress } from '@/components/atoms/progress';

const meta = {
  title: 'Atoms/Progress',
  component: Progress,
  args: { value: 40, 'aria-label': 'Confirming' },
  argTypes: { value: { control: { type: 'range', min: 0, max: 100, step: 5 } } },
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('progressbar', { name: 'Confirming' })).toHaveValue(40);
  },
};

export const Empty: Story = { args: { value: 0 } };
export const Complete: Story = { args: { value: 100 } };
