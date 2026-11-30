import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Spinner } from '@/components/atoms/spinner';
import { Textarea } from '@/components/atoms/textarea';
import { useEmit } from '@/hooks/useEmit';
import { useFlowStatus } from '@/hooks/useFlowStatus';
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH, parseTags } from '@/lib/note';
import type { Note } from '@/types/note';

/** Form-level checks, for inline messages. The flow's `input` and the server validate again. */
const noteSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  body: z.string().max(MAX_BODY_LENGTH),
  tags: z.string(),
});

type NoteFormValues = z.infer<typeof noteSchema>;

interface NoteFormProps {
  /** The note being edited. Without one the form creates a note. */
  note?: Note;
  onCancel: () => void;
}

/**
 * Organism: collects a note and raises the COMMAND `flows:note.submit` from its root element.
 * That is all it does: no fetch, no mutation, no navigation. The UI flow `note/submit_note`
 * takes it from there (save, toast, back to the list), and the pending state comes back through
 * `useFlowStatus`, which reads what the dom trigger wrote to the store.
 *
 * A save that fails (the flow rolls back and explains) or is cancelled leaves everything the
 * user typed in place, ready to send again.
 */
export function NoteForm({ note, onCancel }: NoteFormProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLFormElement>(null);
  const emit = useEmit(root);
  const { isPending, status, error } = useFlowStatus('note.submit');

  const form = useForm<NoteFormValues>({
    resolver: zodResolver(noteSchema),
    defaultValues: {
      title: note?.title ?? '',
      body: note?.body ?? '',
      tags: note?.tags.join(', ') ?? '',
    },
  });

  const handleSubmit = form.handleSubmit((values) => {
    emit('note.submit', {
      ...(note ? { id: note._id } : {}),
      title: values.title.trim(),
      body: values.body,
      tags: parseTags(values.tags),
    });
  });

  return (
    <form ref={root} onSubmit={handleSubmit} className="space-y-4" aria-busy={isPending}>
      <div className="space-y-2">
        <Label htmlFor="title">{t('notes.titleLabel')}</Label>
        <Input id="title" placeholder={t('notes.titlePlaceholder')} disabled={isPending} {...form.register('title')} />
        {form.formState.errors.title ? (
          <p role="alert" className="text-sm text-destructive">{t('notes.errors.title')}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="body">{t('notes.bodyLabel')}</Label>
        <Textarea
          id="body"
          rows={8}
          placeholder={t('notes.bodyPlaceholder')}
          disabled={isPending}
          {...form.register('body')}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="tags">{t('notes.tagsLabel')}</Label>
        <Input id="tags" placeholder={t('notes.tagsPlaceholder')} disabled={isPending} {...form.register('tags')} />
      </div>

      {status === 'invalid' ? (
        <p role="alert" className="text-sm text-destructive">{t('notes.errors.invalid')}</p>
      ) : null}
      {status === 'error' ? (
        <p role="alert" className="text-sm text-destructive">{error?.message ?? t('common.error')}</p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('notes.cancel')}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? <Spinner label={t('notes.saving')} /> : null}
          {isPending ? t('notes.saving') : t('notes.save')}
        </Button>
      </div>
    </form>
  );
}
