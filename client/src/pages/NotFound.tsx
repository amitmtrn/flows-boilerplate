import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/atoms/button';
import { EmptyState } from '@/components/molecules/EmptyState';
import { AppShell } from '@/components/templates/AppShell';

export default function NotFound() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <AppShell>
      <EmptyState
        title="404"
        description={window.location.pathname}
        action={<Button variant="outline" onClick={() => navigate('/')}>{t('common.back')}</Button>}
      />
    </AppShell>
  );
}
