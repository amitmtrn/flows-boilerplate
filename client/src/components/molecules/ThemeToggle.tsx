import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/atoms/button';

/**
 * Molecule: switches between the light and the dark palette. The theme itself belongs to
 * next-themes (it sets `data-theme` on <html> and persists the choice); until the user picks
 * one, the system setting applies. Both icons are rendered and CSS shows the right one, so the
 * first paint needs no JavaScript to know the theme.
 */
export function ThemeToggle() {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const next = resolvedTheme === 'dark' ? 'light' : 'dark';

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(next)}
      aria-label={next === 'dark' ? t('common.themeDark') : t('common.themeLight')}
    >
      <Moon className="dark:hidden" />
      <Sun className="hidden dark:block" />
    </Button>
  );
}
