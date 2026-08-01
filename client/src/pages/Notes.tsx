import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { NoteList } from '@/components/organisms/notes/NoteList';
import { AppShell } from '@/components/templates/AppShell';

interface NotesProps {
  archived?: boolean;
}

/** Page: route handler — delegates layout to the template and content to the organism. */
export default function Notes({ archived = false }: NotesProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <AppShell
      title={archived ? t('nav.archived') : t('notes.title')}
      actions={archived ? undefined : (
        <Button onClick={() => navigate('/notes/new')}>
          <Plus />
          {t('notes.new')}
        </Button>
      )}
    >
      <NoteList archived={archived} />
    </AppShell>
  );
}
