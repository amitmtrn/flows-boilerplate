import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '@/components/atoms/badge';

const meta = {
  title: 'Atoms/Badge',
  component: Badge,
  args: { children: 'Held' },
  argTypes: { variant: { control: 'select', options: ['default', 'secondary', 'destructive', 'outline'] } },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Variants: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      {(['default', 'secondary', 'outline', 'destructive'] as const).map((variant) => (
        <Badge key={variant} {...args} variant={variant}>{variant}</Badge>
      ))}
    </div>
  ),
};
