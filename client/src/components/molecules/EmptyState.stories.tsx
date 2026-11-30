import type { Meta, StoryObj } from '@storybook/react-vite';
import { FileText } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { EmptyState } from '@/components/molecules/EmptyState';

const meta = {
  title: 'Molecules/EmptyState',
  component: EmptyState,
  args: { title: 'No notes yet', description: 'Create your first note to get started.' },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithIcon: Story = { args: { icon: FileText } };
export const WithAction: Story = { args: { icon: FileText, action: <Button>New note</Button> } };
export const TitleOnly: Story = { args: { description: undefined } };
