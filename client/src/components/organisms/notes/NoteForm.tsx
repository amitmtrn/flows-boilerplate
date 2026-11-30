import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Spinner } from '@/components/atoms/spinner';
import { Textarea } from '@/components/atoms/textarea';
import type { Note } from '@/types/note';

/** Mirrors the server's validation in flows/note/create_note.ts — keep the two in step. */
const noteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(20000),
  tags: z.string(),
});

type NoteFormValues = z.infer<typeof noteSchema>;

interface NoteFormProps {
  note?: Note;
  isSubmitting?: boolean;
  onSubmit: (values: { title: string; body: string; tags: string[] }) => void;
  onCancel: () => void;
}

/** Organism: feature-specific composition with form state and submit handling. */
export function NoteForm({ note, isSubmitting, onSubmit, onCancel }: NoteFormProps) {
  const { t } = useTranslation();

  const form = useForm<NoteFormValues>({
    resolver: zodResolver(noteSchema),
    defaultValues: {
      title: note?.title ?? '',
      body: note?.body ?? '',
      tags: note?.tags.join(', ') ?? '',
    },
  });

  const handleSubmit = form.handleSubmit((values) => {
    onSubmit({
      title: values.title.trim(),
      body: values.body,
      tags: values.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
    });
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="title">{t('notes.titleLabel')}</Label>
        <Input id="title" placeholder={t('notes.titlePlaceholder')} {...form.register('title')} />
        {form.formState.errors.title ? (
          <p className="text-sm text-norn-error-text">{t('notes.titleLabel')}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="body">{t('notes.bodyLabel')}</Label>
        <Textarea
          id="body"
          rows={8}
          placeholder={t('notes.bodyPlaceholder')}
          {...form.register('body')}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="tags">{t('notes.tagsLabel')}</Label>
        <Input id="tags" placeholder={t('notes.tagsPlaceholder')} {...form.register('tags')} />
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('notes.cancel')}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          {t('notes.save')}
        </Button>
      </div>
    </form>
  );
}
