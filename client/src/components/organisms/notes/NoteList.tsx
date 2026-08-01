import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { FileText, Plus } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { Skeleton } from '@/components/atoms/skeleton';
import { toast } from '@/components/atoms/sonner';
import { ConfirmDialog } from '@/components/molecules/ConfirmDialog';
import { EmptyState } from '@/components/molecules/EmptyState';
import { NoteCard } from '@/components/molecules/NoteCard';
import { useDeleteNote, useNotes, useUpdateNote } from '@/hooks/useNotes';
import type { Note } from '@/types/note';

interface NoteListProps {
  archived?: boolean;
}

/**
 * Organism: owns the data for this section — queries, mutations, navigation and toasts. The
 * molecules below it stay presentational, which is what makes them reusable elsewhere.
 */
export function NoteList({ archived = false }: NoteListProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null);

  const { data, isPending, isError, refetch } = useNotes({ archived });
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();

  const handleToggleArchive = (note: Note) => {
    updateNote.mutate(
      { id: note._id, archived: !note.archived },
      {
        onSuccess: () => toast.success(t('notes.updated')),
        onError: (error) => toast.error(t('notes.saveFailed'), { description: error.message }),
      },
    );
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;

    deleteNote.mutate(pendingDelete._id, {
      onSuccess: () => toast.success(t('notes.deleted')),
      onError: (error) => toast.error(t('common.error'), { description: error.message }),
    });
    setPendingDelete(null);
  };

  if (isPending) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((index) => <Skeleton key={index} className="h-28 w-full" />)}
      </div>
    );
  }

  if (isError) {
    return (
      <EmptyState
        title={t('notes.loadFailed')}
        action={<Button variant="outline" onClick={() => refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  if (data.notes.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title={archived ? t('notes.emptyArchived') : t('notes.empty')}
        description={archived ? t('notes.emptyArchivedDescription') : t('notes.emptyDescription')}
        action={archived ? undefined : (
          <Button onClick={() => navigate('/notes/new')}>
            <Plus />
            {t('notes.new')}
          </Button>
        )}
      />
    );
  }

  return (
    <>
      <div className="space-y-3">
        {data.notes.map((note) => (
          <NoteCard
            key={note._id}
            note={note}
            isBusy={updateNote.isPending || deleteNote.isPending}
            onEdit={(target) => navigate(`/notes/${target._id}`)}
            onDelete={setPendingDelete}
            onToggleArchive={handleToggleArchive}
          />
        ))}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('notes.deleteConfirmTitle')}
        description={t('notes.deleteConfirmBody')}
        onConfirm={handleConfirmDelete}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
      />
    </>
  );
}
