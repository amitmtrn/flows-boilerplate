import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { expect } from 'storybook/test';
import { RequireAuth } from '@/components/organisms/auth/RequireAuth';

const meta = {
  title: 'Organisms/Auth/RequireAuth',
  component: RequireAuth,
  args: { children: <p>Members only</p> },
  parameters: { app: { route: '/notes' } },
  // A tiny route table, so the redirect of the anonymous case has somewhere to land.
  render: (args) => (
    <Routes>
      <Route path="/notes" element={<RequireAuth {...args} />} />
      <Route path="/login" element={<p>Login page</p>} />
    </Routes>
  ),
} satisfies Meta<typeof RequireAuth>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Authenticated: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Members only')).toBeInTheDocument();
  },
};

export const Initializing: Story = {
  parameters: { app: { route: '/notes', auth: { status: 'initializing', account: null } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toBeInTheDocument();
    await expect(canvas.queryByText('Members only')).toBeNull();
  },
};

export const Anonymous: Story = {
  parameters: { app: { route: '/notes', auth: { status: 'anonymous', account: null } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Login page')).toBeInTheDocument();
  },
};
