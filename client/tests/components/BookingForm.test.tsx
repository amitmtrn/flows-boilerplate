// @vitest-environment jsdom
/**
 * Organism test (the only test that needs a DOM): BookingForm raises `flows:booking.submit`
 * with the right detail and shows the pending state. The flow behind the event is a stand-in
 * that never finishes: what a submit DOES is covered by tests/flows, in Node.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n/config';
import { BookingForm } from '@/components/organisms/booking/BookingForm';
import { input } from '@/flows/booking/submit_booking';
import { createStorePort } from '@/infra/storePort';
import { createAppStore } from '@/store';
import { FlowScope } from '@/triggers/FlowScope';
import { startDomTrigger, type DomRuntime } from '@/triggers/dom';
import { fakePorts } from '../support/fakePorts';

let runtime: DomRuntime | undefined;

afterEach(() => {
  runtime?.stop();
  runtime = undefined;
  cleanup();
});

function setup(props: Parameters<typeof BookingForm>[0] = {}) {
  const store = createAppStore();
  const started = vi.fn();
  const fakes = fakePorts();

  // The real trigger on the real (jsdom) document, with the real `input` schema of the flow.
  runtime = startDomTrigger({
    ports: { ...fakes.ports, store: createStorePort(store) },
    base: './flows',
    modules: {
      './flows/booking/submit_booking.ts': {
        triggers: [{ type: 'dom', event: 'booking.submit', concurrency: 'drop' }],
        input,
        default: [(data: unknown) => { started(data); return new Promise(() => undefined); }],
      },
    },
  });

  const seen: CustomEvent[] = [];
  const listener = (event: Event) => seen.push(event as CustomEvent);
  document.addEventListener('flows:booking.submit', listener);

  const view = render(
    <Provider store={store}>
      <FlowScope prefix="booking/">
        <BookingForm {...props} />
      </FlowScope>
    </Provider>,
  );

  const fill = (date: string, guests: string, note = '') => {
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: date } });
    fireEvent.change(screen.getByLabelText('Guests'), { target: { value: guests } });
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: note } });
  };

  return {
    store, started, seen, fakes, fill,
    form: view.container.querySelector('form')!,
    button: () => screen.getByRole('button') as HTMLButtonElement,
    off: () => document.removeEventListener('flows:booking.submit', listener),
  };
}

describe('<BookingForm />', () => {
  it('emits flows:booking.submit from its root element with the form values as the detail', async () => {
    const t = setup();
    t.fill('2030-01-15', '4', '  window seat  ');

    fireEvent.submit(t.form);

    expect(t.seen).toHaveLength(1);
    const event = t.seen[0]!;
    expect(event.type).toBe('flows:booking.submit');
    expect(event.detail).toEqual({ date: '2030-01-15', guests: 4, note: 'window seat' });
    expect(event.target).toBe(t.form);
    expect([event.bubbles, event.composed, event.cancelable]).toEqual([true, true, true]);

    // The trigger validated the detail and started the flow with it.
    await waitFor(() => expect(t.started).toHaveBeenCalledTimes(1));
    expect(t.started.mock.calls[0]![0]).toMatchObject({ event: 'booking.submit', detail: { date: '2030-01-15', guests: 4, note: 'window seat' } });
    t.off();
  });

  it('shows the pending state from the flows slice, without the form tracking it itself', async () => {
    const t = setup();
    t.fill('2030-01-15', '2');
    expect(t.button().disabled).toBe(false);
    expect(t.button().textContent).toBe('Book');

    fireEvent.submit(t.form);

    await waitFor(() => expect(t.button().disabled).toBe(true));
    expect(t.button().textContent).toBe('Booking…');
    expect(t.form.getAttribute('aria-busy')).toBe('true');
    expect((screen.getByLabelText('Date') as HTMLInputElement).disabled).toBe(true);
    expect(t.store.getState().flows.byEvent['booking.submit']).toMatchObject({ status: 'running', flowId: 'booking/submit_booking' });

    // A second submit while pending is dropped by the trigger: the flow started once.
    fireEvent.submit(t.form);
    expect(t.started).toHaveBeenCalledTimes(1);
    t.off();
  });

  it('leaves the note out of the detail when it is empty, and takes its initial values from props', () => {
    const t = setup({ initialDate: '2030-02-01', initialGuests: 6 });

    fireEvent.submit(t.form);

    expect(t.seen[0]!.detail).toEqual({ date: '2030-02-01', guests: 6 });
    t.off();
  });

  it('shows a message, and starts no flow, when the trigger rejects the detail', async () => {
    const t = setup();
    t.fill('', '0');

    fireEvent.submit(t.form);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Check the date and the number of guests.'));
    expect(t.started).not.toHaveBeenCalled();
    expect(t.fakes.mocks.monitor.captureError).toHaveBeenCalled();
    expect(t.button().disabled).toBe(false);
    t.off();
  });

  it('emits nothing that a flow hears once the route scope is gone', () => {
    const t = setup();
    t.fill('2030-01-15', '2');
    cleanup(); // unmounts <FlowScope>: the booking/* triggers are removed

    const handled = !document.dispatchEvent(new CustomEvent('flows:booking.submit', { detail: { date: '2030-01-15', guests: 2 }, cancelable: true }));
    expect(handled).toBe(false);
    expect(t.started).not.toHaveBeenCalled();
    t.off();
  });
});
