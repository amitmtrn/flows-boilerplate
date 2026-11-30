import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { ThemeToggle } from '@/components/molecules/ThemeToggle';

const meta = {
  title: 'Molecules/ThemeToggle',
  component: ThemeToggle,
} satisfies Meta<typeof ThemeToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

/** With the toolbar theme on "system" the button really switches; a forced theme wins over it. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /Switch to (dark|light) theme/ })).toBeInTheDocument();
  },
};
