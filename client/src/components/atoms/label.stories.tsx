import type { Meta, StoryObj } from '@storybook/react-vite';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';

const meta = {
  title: 'Atoms/Label',
  component: Label,
  args: { children: 'Title' },
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithInput: Story = {
  render: (args) => (
    <div className="max-w-sm space-y-2">
      <Label {...args} htmlFor="label-story-input" />
      <Input id="label-story-input" placeholder="Note title" />
    </div>
  ),
};
