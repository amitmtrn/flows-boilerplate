import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { AppHeader } from '@/components/organisms/AppHeader';
import { account } from '@/storybook/fixtures';

const signOut = fn(async () => undefined);

const meta = {
  title: 'Organisms/AppHeader',
  component: AppHeader,
  parameters: { layout: 'fullscreen', app: { route: '/notes', auth: { signOut } } },
} satisfies Meta<typeof AppHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {
  play: async ({ canvas, userEvent }) => {
    signOut.mockClear();
    await expect(canvas.getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByText('Ada Lovelace')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }));
    await expect(signOut).toHaveBeenCalledTimes(1);
  },
};

export const OnArchived: Story = { parameters: { app: { route: '/notes/archived', auth: { signOut, account: account({ name: null }) } } } };

export const SignedOut: Story = {
  parameters: { app: { route: '/login', auth: { status: 'anonymous', account: null } } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('navigation')).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Sign out' })).toBeNull();
  },
};
