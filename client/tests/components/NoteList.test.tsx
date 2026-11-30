// @vitest-environment jsdom
/**
 * Organism test: the card of a note that was just created takes focus, deterministically.
 *
 * The REAL flows (note/submit_note → flows:note.created → note/reveal_note) run on the real
 * trigger on the jsdom document, with the real store and a real QueryClient behind the store and
 * cache ports and the real dom port. Only the server is fake: the write (server port) and the list (api client).
 *
 * There is no poll to advance: no fake timers, and the clock port never sleeps. The flow records
 * the id in the store; the card focuses itself in the effect of the render that shows it.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import '@/i18n/config';
import { NoteList } from '@/components/organisms/notes/NoteList';
import { createCachePort } from '@/infra/cachePort';
import { createAppDomPort } from '@/infra/domPort';
import { createStorePort } from '@/infra/storePort';
import { queryKeys } from '@/lib/queryKeys';
import { ServerFlowError } from '@/lib/serverFlowError';
import { createAppStore } from '@/store';
import { revealRequested } from '@/store/slices/noteUiSlice';
import { PENDING, fakeApiCalls, setFakeApi } from '@/storybook/fakeApi';
import { FlowScope } from '@/triggers/FlowScope';
import { startDomTrigger, type DomRuntime } from '@/triggers/dom';
import type { Note } from '@/types/note';
import { deferred, fakePorts, note } from '../support/fakePorts';
import { flowModules } from '../support/runtime';

vi.mock('@/infra/apiClient', () => import('@/storybook/fakeApi'));

const OLD = note({ _id: 'n1', title: 'Groceries' });
const NEW = note({ _id: 'n9', title: 'Brand new' });
const DETAIL = { title: 'Brand new', body: '', tags: [] };

let runtime: DomRuntime | undefined;

beforeAll(() => { Element.prototype.scrollIntoView ??= () => undefined; });

afterEach(() => {
  runtime?.stop();
  runtime = undefined;
  cleanup();
});

function setup(options: { list?: () => unknown } = {}) {
  const store = createAppStore();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const fakes = fakePorts();
  const server: Note[] = [OLD];
  setFakeApi({ 'GET notes': options.list ?? (() => [...server]) });

  runtime = startDomTrigger({
    ports: { ...fakes.ports, store: createStorePort(store), cache: createCachePort(queryClient), dom: createAppDomPort() },
    modules: flowModules,
    base: '/src/flows',
  });

  const mount = () => render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <FlowScope prefix="note/">
            <NoteList />
          </FlowScope>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>,
  );

  return {
    store, queryClient, fakes, server, mount,
    /** Like NoteForm: a `flows:note.submit` event on the document. */
    submit: (detail: object) => { document.dispatchEvent(new CustomEvent('flows:note.submit', { detail, bubbles: true, cancelable: true })); },
    card: (title: string) => screen.getByText(title).closest<HTMLElement>('[tabindex="-1"]')!,
    status: (event: 'note.submit' | 'note.created') => store.getState().flows.byEvent[event]?.status,
    revealId: () => store.getState().noteUi.revealId,
    listRequests: () => fakeApiCalls().filter((call) => call.method === 'GET' && call.path === 'notes').length,
  };
}

describe('<NoteList />: focus of a newly created note', () => {
  it('focuses the card of the created note after the render that shows it, then clears the request', async () => {
    const t = setup();
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    t.fakes.mocks.server.call.mockImplementation(async () => { t.server.unshift(NEW); return NEW; });
    t.mount();
    await screen.findByText('Groceries');
    expect(document.activeElement).toBe(document.body);

    t.submit(DETAIL);

    await waitFor(() => expect(document.activeElement).toBe(t.card('Brand new')));
    expect(scroll.mock.contexts).toEqual([t.card('Brand new')]);
    expect(t.revealId()).toBeNull();
    expect([t.status('note.submit'), t.status('note.created')]).toEqual(['done', 'done']);
    // Not a poll: the only sleeps a flow can take go through the clock port.
    expect(t.fakes.mocks.clock.sleep).not.toHaveBeenCalled();
    expect(vi.isFakeTimers()).toBe(false);
  });

  it('keeps the request while the list is still refetching, and focuses in the render that brings the card', async () => {
    const answers = [deferred<Note[]>(), deferred<Note[]>()];
    let asked = 0;
    const t = setup({ list: () => answers[asked++]!.promise });
    t.fakes.mocks.server.call.mockResolvedValue(NEW);
    t.mount();
    await act(async () => { answers[0]!.resolve([OLD]); });
    await screen.findByText('Groceries');

    t.submit(DETAIL);
    await waitFor(() => expect(t.status('note.created')).toBe('done'));

    // The flows are done, the refetch is not: the old list is on screen, nothing has focus.
    expect(t.listRequests()).toBe(2);
    expect(screen.queryByText('Brand new')).toBeNull();
    expect(t.revealId()).toBe('n9');
    expect(document.activeElement).toBe(document.body);

    await act(async () => { answers[1]!.resolve([NEW, OLD]); });

    await waitFor(() => expect(document.activeElement).toBe(t.card('Brand new')));
    expect(t.revealId()).toBeNull();
  });

  it('a list that mounts after the request (navigation) focuses the card once it has loaded it', async () => {
    const t = setup({ list: () => [NEW, OLD] });
    // What showSaved leaves behind before the list page renders: a stale list without the note.
    t.queryClient.setQueryData(queryKeys.notes.list({ archived: false }), { notes: [OLD] });
    await t.queryClient.invalidateQueries({ queryKey: queryKeys.notes.lists() });
    t.store.dispatch(revealRequested('n9'));

    t.mount();

    // First render: the stale list, refetching. The request is kept, not dropped.
    expect(screen.queryByText('Brand new')).toBeNull();
    expect(t.revealId()).toBe('n9');
    await waitFor(() => expect(document.activeElement).toBe(t.card('Brand new')));
    expect(t.revealId()).toBeNull();
  });

  it('focuses once: a later render of the same list does not take the focus back', async () => {
    const t = setup({ list: () => [NEW, OLD] });
    t.store.dispatch(revealRequested('n9'));
    t.mount();
    await waitFor(() => expect(document.activeElement).toBe(t.card('Brand new')));

    const edit = screen.getAllByRole('button', { name: 'Edit' })[1]!;
    act(() => edit.focus());
    await act(async () => { await t.queryClient.invalidateQueries({ queryKey: queryKeys.notes.lists() }); });

    expect(t.listRequests()).toBe(2);
    expect(document.activeElement).toBe(edit);
  });

  it('focuses nothing for an edit', async () => {
    const t = setup();
    t.fakes.mocks.server.call.mockResolvedValue({ ...OLD, title: 'Shopping' });
    t.mount();
    await screen.findByText('Groceries');

    t.submit({ id: 'n1', title: 'Shopping', body: '', tags: [] });

    await waitFor(() => expect(t.status('note.submit')).toBe('done'));
    await waitFor(() => expect(t.listRequests()).toBe(2));
    expect(t.status('note.created')).toBeUndefined();
    expect(t.revealId()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('focuses nothing when the create fails', async () => {
    const t = setup();
    t.fakes.mocks.server.call.mockRejectedValue(new ServerFlowError({ status: 400, code: 'HTTP_400', message: 'title: is required', retriable: false }));
    t.mount();
    await screen.findByText('Groceries');

    t.submit(DETAIL);

    await waitFor(() => expect(t.fakes.mocks.toast.show).toHaveBeenCalledWith('notes.saveFailed', 'error'));
    await waitFor(() => expect(t.status('note.submit')).toBe('done'));
    expect(t.status('note.created')).toBeUndefined();
    expect(t.revealId()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('drops a request the loaded list cannot honour, so it cannot steal the focus later', async () => {
    const t = setup(); // the server list never holds n9 (another page, archived, deleted meanwhile)
    t.store.dispatch(revealRequested('n9'));
    t.mount();

    await screen.findByText('Groceries');
    await waitFor(() => expect(t.revealId()).toBeNull());
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps the request while the list has not loaded at all', async () => {
    const t = setup();
    setFakeApi({ 'GET notes': PENDING });
    t.store.dispatch(revealRequested('n9'));
    t.mount();
    await act(async () => { await Promise.resolve(); });

    expect(t.revealId()).toBe('n9');
  });
});
