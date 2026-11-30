import { useCallback, useEffect, useState } from 'react';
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
import { pendingAsNote } from '@/lib/note';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { revealCleared, selectPendingNotes, selectRevealId } from '@/store/slices/noteUiSlice';
import type { Note } from '@/types/note';

const noop = () => undefined;

interface NoteListProps {
  archived?: boolean;
}

/**
 * Organism: the notes of the signed-in account.
 *   • reads   server rows from TanStack Query (`useNotes`), and the saves that are in flight
 *             from the store (written by the UI flow `note/submit_note`): a new note shows as
 *             an optimistic card, an edited one as a busy card
 *   • writes  archive and delete are one-step mutations (hooks); creating and editing is a UI
 *             flow, started by NoteForm
 *   • focus   the UI flow `note/reveal_note` records the id of a note that was just created
 *             (`revealId` in the store). The card with that id focuses itself in an effect of
 *             the render that shows it, and the request is cleared. Nothing waits or polls: if
 *             the list is still loading, the render that brings the card runs the effect.
 * The molecules below it stay presentational, which is what makes them reusable elsewhere.
 */
export function NoteList({ archived = false }: NoteListProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null);

  const { data, isPending, isError, isFetching, refetch } = useNotes({ archived });
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const pending = useAppSelector(selectPendingNotes);
  const revealId = useAppSelector(selectRevealId);
  const dispatch = useAppDispatch();
  const creating = archived ? [] : pending.filter((save) => save.id === null);
  const savingIds = new Set(pending.map((save) => save.id));

  // A request this list cannot honour is dropped as soon as that is known: the list is loaded,
  // no refetch is running and the note is not in it (another page, the archive, a failed load).
  // Otherwise it would steal the focus whenever that note showed up later.
  const settled = !isFetching && (isError || data !== undefined);
  const listed = data?.notes.some((note) => note._id === revealId) ?? false;
  const clearReveal = useCallback(() => {
    if (revealId !== null) dispatch(revealCleared(revealId));
  }, [dispatch, revealId]);
  useEffect(() => {
    if (settled && !listed) clearReveal();
  }, [clearReveal, settled, listed]);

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

  if (data.notes.length === 0 && creating.length === 0) {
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
        {creating.map((save) => (
          <NoteCard
            key={save.tempId}
            note={pendingAsNote(save)}
            pending
            onEdit={noop}
            onDelete={noop}
            onToggleArchive={noop}
          />
        ))}

        {data.notes.map((note) => (
          <NoteCard
            key={note._id}
            note={note}
            reveal={note._id === revealId}
            onRevealed={clearReveal}
            isBusy={updateNote.isPending || deleteNote.isPending || savingIds.has(note._id)}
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
