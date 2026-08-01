import type { ReactNode } from 'react';
import { AppHeader } from '@/components/organisms/AppHeader';

interface AppShellProps {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Template: page-level layout scaffold. It composes organisms and defines structure — it must
 * not contain routing or navigation decisions, which belong to the pages.
 */
export function AppShell({ title, actions, children }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <AppHeader />

      <main className="container flex-1 py-8">
        {title || actions ? (
          <div className="mb-6 flex items-center justify-between gap-4">
            {title ? <h1 className="text-2xl font-semibold tracking-tight">{title}</h1> : <div />}
            {actions}
          </div>
        ) : null}

        {children}
      </main>
    </div>
  );
}
