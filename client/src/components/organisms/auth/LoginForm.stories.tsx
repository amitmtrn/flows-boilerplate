import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Toaster } from '@/components/atoms/sonner';
import { LoginForm } from '@/components/organisms/auth/LoginForm';

const signIn = fn(async () => undefined);

const meta = {
  title: 'Organisms/Auth/LoginForm',
  component: LoginForm,
  parameters: { app: { auth: { status: 'anonymous', account: null, signIn } } },
} satisfies Meta<typeof LoginForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    signIn.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Continue with Google' }));
    await expect(signIn).toHaveBeenCalledTimes(1);
  },
};

export const NotConfigured: Story = {
  parameters: { app: { auth: { status: 'anonymous', account: null, isConfigured: false } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Continue with Google' })).toBeDisabled();
  },
};

const failingSignIn = async () => { throw new Error('The popup was closed.'); };

export const Failed: Story = {
  parameters: { app: { auth: { status: 'anonymous', account: null, signIn: failingSignIn } } },
  render: () => <><LoginForm /><Toaster /></>,
};
