import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LanguageToggle } from '@/components/molecules/LanguageToggle';

const meta = {
  title: 'Molecules/LanguageToggle',
  component: LanguageToggle,
} satisfies Meta<typeof LanguageToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shows the language it switches TO. Clicking twice comes back to the language of the toolbar. */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const html = canvasElement.ownerDocument.documentElement;
    await expect(canvas.getByRole('button')).toHaveTextContent('he');

    await userEvent.click(canvas.getByRole('button'));
    await expect(html).toHaveAttribute('dir', 'rtl');
    await expect(canvas.getByRole('button')).toHaveTextContent('en');

    await userEvent.click(canvas.getByRole('button'));
    await expect(html).toHaveAttribute('dir', 'ltr');
  },
};
