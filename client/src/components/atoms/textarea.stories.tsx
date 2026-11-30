import type { Meta, StoryObj } from '@storybook/react-vite';
import { Textarea } from '@/components/atoms/textarea';

const meta = {
  title: 'Atoms/Textarea',
  component: Textarea,
  args: { 'aria-label': 'Body', placeholder: 'Write something…', rows: 4 },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Filled: Story = { args: { defaultValue: 'Oat milk, rye bread, two lemons.' } };
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Read only' } };
