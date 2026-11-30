import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Archive, ArchiveRestore, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { cn } from '@/lib/utils';
import type { Note } from '@/types/note';

interface NoteCardProps {
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (note: Note) => void;
  onToggleArchive: (note: Note) => void;
  isBusy?: boolean;
  /** Scroll this card into view and focus it, in an effect of the render that shows it. */
  reveal?: boolean;
  /** Raised once the card took focus, so the owner can clear its request. Keep it stable (`useCallback`). */
  onRevealed?: () => void;
  /** An optimistic card: the save has not been answered yet. */
  pending?: boolean;
}

/**
 * Molecule: presentational only. It receives a note and raises intent through callbacks — it
 * never fetches, mutates, or reads a store. That is what keeps it reusable in any list.
 */
export function NoteCard({ note, onEdit, onDelete, onToggleArchive, isBusy, reveal, onRevealed, pending }: NoteCardProps) {
  const { t } = useTranslation();
  const card = useRef<HTMLDivElement>(null);

  // After the render that shows the card: it is in the document, so focus cannot miss.
  useEffect(() => {
    if (!reveal || !card.current) return;
    card.current.scrollIntoView?.({ block: 'nearest' });
    card.current.focus({ preventScroll: true });
    onRevealed?.();
  }, [reveal, onRevealed]);

  return (
    <Card
      ref={card}
      tabIndex={-1}
      aria-busy={pending || undefined}
      className={cn('focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', pending && 'opacity-70')}
    >
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
        <div className="min-w-0 space-y-1.5">
          <CardTitle className="truncate">{note.title}</CardTitle>
          {note.tags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {note.tags.map((tag) => (
                <Badge key={tag} variant="secondary">{tag}</Badge>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon"
            disabled={isBusy || pending}
            onClick={() => onEdit(note)}
            aria-label={t('notes.edit')}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={isBusy || pending}
            onClick={() => onToggleArchive(note)}
            aria-label={note.archived ? t('notes.unarchive') : t('notes.archive')}
          >
            {note.archived ? <ArchiveRestore /> : <Archive />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={isBusy || pending}
            onClick={() => onDelete(note)}
            aria-label={t('notes.delete')}
          >
            <Trash2 />
          </Button>
        </div>
      </CardHeader>

      {note.body ? (
        <CardContent>
          <p className="line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{note.body}</p>
        </CardContent>
      ) : null}
    </Card>
  );
}
