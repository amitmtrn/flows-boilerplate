import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { Skeleton } from '@/components/atoms/skeleton';
import { toast } from '@/components/atoms/sonner';
import { EmptyState } from '@/components/molecules/EmptyState';
import { NoteForm } from '@/components/organisms/notes/NoteForm';
import { AppShell } from '@/components/templates/AppShell';
import { useCreateNote, useNote, useUpdateNote } from '@/hooks/useNotes';

/** Page: handles both create and edit, deciding which by the route param. */
export default function NoteEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new' || id === undefined;

  const { data: note, isPending, isError } = useNote(isNew ? undefined : id);
  const createNote = useCreateNote();
  const updateNote = useUpdateNote();

  const handleSubmit = (values: { title: string; body: string; tags: string[] }) => {
    const options = {
      onSuccess: () => {
        toast.success(isNew ? t('notes.created') : t('notes.updated'));
        navigate('/notes');
      },
      onError: (error: Error) => toast.error(t('notes.saveFailed'), { description: error.message }),
    };

    if (isNew) {
      createNote.mutate(values, options);
      return;
    }

    updateNote.mutate({ id: id!, ...values }, options);
  };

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
        <NoteForm
          note={isNew ? undefined : note}
          isSubmitting={createNote.isPending || updateNote.isPending}
          onSubmit={handleSubmit}
          onCancel={() => navigate('/notes')}
        />
      </div>
    </AppShell>
  );
}
