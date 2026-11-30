import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { Skeleton } from '@/components/atoms/skeleton';
import { EmptyState } from '@/components/molecules/EmptyState';
import { NoteForm } from '@/components/organisms/notes/NoteForm';
import { AppShell } from '@/components/templates/AppShell';
import { useNote } from '@/hooks/useNotes';

/**
 * Page: handles both create and edit, deciding which by the route param. It reads the note (a
 * TanStack Query hook) and picks the template; SAVING is not its business: NoteForm raises
 * `flows:note.submit` and the UI flow `note/submit_note` does the rest, navigation included.
 */
export default function NoteEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new' || id === undefined;

  const { data: note, isPending, isError } = useNote(isNew ? undefined : id);

  if (!isNew && isPending) {
    return (
      <AppShell>
        <Skeleton className="h-96 w-full" />
      </AppShell>
    );
  }

  if (!isNew && isError) {
    return (
      <AppShell>
        <EmptyState title={t('notes.notFound')} />
      </AppShell>
    );
  }

  return (
    <AppShell title={isNew ? t('notes.new') : t('notes.edit')}>
      <div className="max-w-2xl">
        <NoteForm note={isNew ? undefined : note} onCancel={() => navigate('/notes')} />
      </div>
    </AppShell>
  );
}
