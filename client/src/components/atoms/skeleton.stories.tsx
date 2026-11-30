import type { Meta, StoryObj } from '@storybook/react-vite';
import { Skeleton } from '@/components/atoms/skeleton';

const meta = {
  title: 'Atoms/Skeleton',
  component: Skeleton,
  args: { className: 'h-20 w-full max-w-md' },
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const List: Story = {
  render: () => (
    <div className="max-w-md space-y-3">
      {[0, 1, 2].map((index) => <Skeleton key={index} className="h-16 w-full" />)}
    </div>
  ),
};
