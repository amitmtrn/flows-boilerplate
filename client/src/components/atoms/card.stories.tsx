import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/atoms/card';

const meta = {
  title: 'Atoms/Card',
  component: Card,
  args: { className: 'max-w-sm' },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <Card {...args}>
      <CardHeader>
        <CardTitle>New note</CardTitle>
        <CardDescription>A title, a body and a few tags.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">The card surface is the surface token; its border is the border token.</p>
      </CardContent>
      <CardFooter className="justify-end">
        <Button>Save</Button>
      </CardFooter>
    </Card>
  ),
};

export const ContentOnly: Story = {
  render: (args) => (
    <Card {...args}>
      <CardContent className="p-4">A card with content only.</CardContent>
    </Card>
  ),
};
