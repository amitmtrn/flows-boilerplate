import { useTranslation } from 'react-i18next';
import { Languages } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { SUPPORTED_LANGUAGES } from '@/lib/config';

/**
 * Molecule: which language is active comes from i18n itself, and switching is one call on it.
 * Persisting the choice and flipping `dir` happen in `i18n/config.ts`, not here.
 */
export function LanguageToggle() {
  const { i18n, t } = useTranslation();
  const current = i18n.language.split('-')[0];

  const next = SUPPORTED_LANGUAGES[
    (SUPPORTED_LANGUAGES.indexOf(current as never) + 1) % SUPPORTED_LANGUAGES.length
  ];

  const handleToggle = () => {
    i18n.changeLanguage(next);
  };

  return (
    <Button variant="ghost" size="sm" onClick={handleToggle} aria-label={t('common.language')}>
      <Languages />
      <span className="uppercase">{next}</span>
    </Button>
  );
}
