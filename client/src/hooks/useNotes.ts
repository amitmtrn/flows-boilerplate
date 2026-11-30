import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiRequestPaged, type Pagination } from '@/infra/apiClient';
import { queryKeys } from '@/lib/queryKeys';
import type { CreateNoteInput, Note, UpdateNoteInput } from '@/types/note';

/**
 * Server state for notes. Every component reads notes through these hooks — no component calls
 * the api client directly, so caching and invalidation stay in one place.
 */

interface NotesFilters {
  archived?: boolean;
  tag?: string | null;
  page?: number;
}

export function useNotes(filters: NotesFilters = {}) {
  return useQuery({
    queryKey: queryKeys.notes.list(filters),
    queryFn: async (): Promise<{ notes: Note[]; pagination?: Pagination }> => {
      const { result, pagination } = await apiRequestPaged<Note[]>('notes', {
        query: {
          archived: filters.archived ?? false,
          tag: filters.tag ?? undefined,
          page: filters.page ?? 1,
        },
      });

      return { notes: result ?? [], pagination };
    },
  });
}

export function useNote(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.notes.detail(id ?? ''),
    queryFn: () => api.get<Note>(`notes/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateNoteInput) => api.post<Note>('notes', input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notes.lists() });
    },
  });
}

export function useUpdateNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...input }: UpdateNoteInput & { id: string }) =>
      api.put<Note>(`notes/${id}`, input),
    onSuccess: (note) => {
      // Seed the detail cache from the response so a following navigation renders instantly.
      queryClient.setQueryData(queryKeys.notes.detail(note._id), note);
      queryClient.invalidateQueries({ queryKey: queryKeys.notes.lists() });
    },
  });
}

export function useDeleteNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.delete<{ _id: string; deleted: boolean }>(`notes/${id}`),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.notes.detail(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.notes.lists() });
    },
  });
}
