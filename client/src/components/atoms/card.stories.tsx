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
        <CardTitle>New booking</CardTitle>
        <CardDescription>Pick a date and the number of guests.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">The card surface is the panel token; its border is the line token.</p>
      </CardContent>
      <CardFooter className="justify-end">
        <Button>Book</Button>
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
