// @vitest-environment jsdom
/**
 * Organism test: NoteForm raises `flows:note.submit` with the right detail and shows the pending
 * state. The flow behind the event is a stand-in that never finishes until the test ends it:
 * what a submit DOES is covered by tests/flows, in Node.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n/config';
import { NoteForm } from '@/components/organisms/notes/NoteForm';
import { input } from '@/flows/note/submit_note';
import { createStorePort } from '@/infra/storePort';
import { createAppStore } from '@/store';
import { FlowScope } from '@/triggers/FlowScope';
import { startDomTrigger, type DomRuntime } from '@/triggers/dom';
import { deferred, fakePorts, note } from '../support/fakePorts';

let runtime: DomRuntime | undefined;

afterEach(() => {
  runtime?.stop();
  runtime = undefined;
  cleanup();
});

function setup(props: Partial<Parameters<typeof NoteForm>[0]> = {}) {
  const store = createAppStore();
  const started = vi.fn();
  const outcome = deferred<'saved' | 'rolled-back' | 'error'>();
  const fakes = fakePorts();
  const onCancel = vi.fn();

  // The real trigger on the real (jsdom) document, with the real `input` schema of the flow.
  runtime = startDomTrigger({
    ports: { ...fakes.ports, store: createStorePort(store) },
    base: './flows',
    modules: {
      './flows/note/submit_note.ts': {
        triggers: [{ type: 'dom', event: 'note.submit', concurrency: 'drop' }],
        input,
        default: [async (data: unknown) => {
          started(data);
          const result = await outcome.promise;
          if (result === 'error') throw new Error('flow failed');
          return { result };
        }],
      },
    },
  });

  const seen: CustomEvent[] = [];
  const listener = (event: Event) => seen.push(event as CustomEvent);
  document.addEventListener('flows:note.submit', listener);

  const view = render(
    <Provider store={store}>
      <FlowScope prefix="note/">
        <NoteForm onCancel={onCancel} {...props} />
      </FlowScope>
    </Provider>,
  );

  const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
  const fill = (title: string, body = '', tags = '') => {
    fireEvent.change(field('Title'), { target: { value: title } });
    fireEvent.change(field('Body'), { target: { value: body } });
    fireEvent.change(field('Tags'), { target: { value: tags } });
  };

  return {
    store, started, seen, fakes, fill, field, onCancel,
    finish: outcome.resolve,
    status: () => store.getState().flows.byEvent['note.submit']?.status,
    form: view.container.querySelector('form')!,
    save: () => screen.getByRole('button', { name: /Save|Saving/ }) as HTMLButtonElement,
    off: () => document.removeEventListener('flows:note.submit', listener),
  };
}

describe('<NoteForm />', () => {
  it('emits flows:note.submit from its root element with the form values as the detail', async () => {
    const t = setup();
    t.fill('  Groceries  ', 'Oat milk', 'home, weekly,, home');

    fireEvent.submit(t.form);

    await waitFor(() => expect(t.seen).toHaveLength(1));
    const event = t.seen[0]!;
    expect(event.type).toBe('flows:note.submit');
    expect(event.detail).toEqual({ title: 'Groceries', body: 'Oat milk', tags: ['home', 'weekly'] });
    expect(event.target).toBe(t.form);
    expect([event.bubbles, event.composed, event.cancelable]).toEqual([true, true, true]);

    // The trigger validated the detail and started the flow with it.
    await waitFor(() => expect(t.started).toHaveBeenCalledTimes(1));
    expect(t.started.mock.calls[0]![0]).toMatchObject({ event: 'note.submit', detail: { title: 'Groceries', body: 'Oat milk', tags: ['home', 'weekly'] } });
    t.off();
  });

  it('sends the id of the note it edits, and starts from its values', async () => {
    const t = setup({ note: note({ _id: 'n7', title: 'Old', body: 'text', tags: ['a', 'b'] }) });
    expect(t.field('Tags').value).toBe('a, b');
    fireEvent.change(t.field('Title'), { target: { value: 'New' } });

    fireEvent.submit(t.form);

    await waitFor(() => expect(t.seen).toHaveLength(1));
    expect(t.seen[0]!.detail).toEqual({ id: 'n7', title: 'New', body: 'text', tags: ['a', 'b'] });
    t.off();
  });

  it('shows the pending state from the flows slice, without the form tracking it itself', async () => {
    const t = setup();
    t.fill('Groceries');
    expect(t.save().disabled).toBe(false);
    expect(t.save().textContent).toBe('Save');

    fireEvent.submit(t.form);

    await waitFor(() => expect(t.save().disabled).toBe(true));
    expect(t.save().textContent).toBe('Saving…');
    expect(t.form.getAttribute('aria-busy')).toBe('true');
    expect(t.field('Title').disabled).toBe(true);
    expect(t.store.getState().flows.byEvent['note.submit']).toMatchObject({ status: 'running', flowId: 'note/submit_note' });

    // A second submit while pending is dropped by the trigger: the flow started once.
    fireEvent.submit(t.form);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(t.started).toHaveBeenCalledTimes(1);
    t.off();
  });

  it.each(['rolled-back', 'error'] as const)('keeps what was typed when the save fails (%s), so it can be sent again', async (failure) => {
    const t = setup();
    t.fill('Groceries', 'Oat milk', 'home');

    fireEvent.submit(t.form);
    await waitFor(() => expect(t.save().disabled).toBe(true));
    t.finish(failure);

    await waitFor(() => expect(t.status()).toBe(failure === 'error' ? 'error' : 'done'));
    await waitFor(() => expect(t.save().disabled).toBe(false));
    expect([t.field('Title').value, t.field('Body').value, t.field('Tags').value]).toEqual(['Groceries', 'Oat milk', 'home']);
    if (failure === 'error') expect(screen.getByRole('alert').textContent).toBe('flow failed');

    fireEvent.submit(t.form);
    await waitFor(() => expect(t.seen).toHaveLength(2));
    expect(t.seen[1]!.detail).toEqual({ title: 'Groceries', body: 'Oat milk', tags: ['home'] });
    t.off();
  });

  it('stops an empty title in the form: a message, no event, no flow', async () => {
    const t = setup();
    t.fill('   ');

    fireEvent.submit(t.form);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Give the note a title'));
    expect(t.seen).toHaveLength(0);
    expect(t.started).not.toHaveBeenCalled();
    t.off();
  });

  it('cancel is a callback: the page decides where it goes', () => {
    const t = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(t.onCancel).toHaveBeenCalledTimes(1);
    expect(t.seen).toHaveLength(0);
    t.off();
  });

  it('emits nothing that a flow hears once the route scope is gone', () => {
    const t = setup();
    cleanup(); // unmounts <FlowScope>: the note/* triggers are removed

    const handled = !document.dispatchEvent(new CustomEvent('flows:note.submit', { detail: { title: 't', body: '', tags: [] }, cancelable: true }));
    expect(handled).toBe(false);
    expect(t.started).not.toHaveBeenCalled();
    t.off();
  });
});
