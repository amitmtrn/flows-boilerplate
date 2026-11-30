import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { LanguageToggle } from '@/components/molecules/LanguageToggle';
import { ThemeToggle } from '@/components/molecules/ThemeToggle';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

/** Organism: reads the auth session and owns the sign-out action. */
export function AppHeader() {
  const { t } = useTranslation();
  const { status, account, signOut } = useAuth();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
      isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
    );

  return (
    <header className="border-b">
      <div className="container flex h-14 items-center justify-between gap-4">
        <div className="flex items-center gap-1">
          <span className="me-2 font-semibold">{t('app.name')}</span>
          {status === 'authenticated' ? (
            <nav className="flex items-center gap-1">
              <NavLink to="/notes" end className={linkClass}>{t('nav.notes')}</NavLink>
              <NavLink to="/notes/archived" className={linkClass}>{t('nav.archived')}</NavLink>
              <NavLink to="/bookings" className={linkClass}>{t('nav.bookings')}</NavLink>
            </nav>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <LanguageToggle />
          <ThemeToggle />
          {status === 'authenticated' ? (
            <>
              <span className="hidden text-sm text-muted-foreground sm:inline">
                {account?.name ?? account?.email}
              </span>
              <Button variant="ghost" size="icon" onClick={signOut} aria-label={t('auth.signOut')}>
                <LogOut />
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}
