// @vitest-environment jsdom
/**
 * Boot smoke test: importing main.tsx wires the whole runtime (ports → Flows → dom trigger →
 * router → React) without a server and without Firebase credentials. A mistake in that wiring
 * would take the entire app down, the notes feature included, so it gets one real run.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { store } from '@/store';
import { scopeFlows } from '@/triggers/dom';

describe('main.tsx', () => {
  afterAll(() => {
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
  });

  it('boots: the trigger is started, app.boot ran app/init, and the router rendered a page', async () => {
    // Placeholder identifiers so the Firebase SDK constructs (it refuses an empty apiKey). Nobody
    // is signed in and nothing is persisted, so the SDK makes no request.
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-api-key');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project');
    // jsdom has no matchMedia; next-themes asks it for the system colour scheme.
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addListener: () => undefined, removeListener: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    document.body.innerHTML = '<div id="root"></div>';
    window.history.replaceState({}, '', '/login');

    await import('@/main');

    // `flows:app.boot` was emitted and handled by app/init (nothing to resume: it just ends).
    await vi.waitFor(() => expect(store.getState().flows.byEvent['app.boot']).toMatchObject({ status: 'done', flowId: 'app/init', error: null }));

    // The router rendered the login route inside the root layout.
    await vi.waitFor(() => expect(document.querySelector('#root')!.textContent).toContain('Continue with Google'));

    // Route-scoped flows are not listening until a page holds the scope.
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined); // the monitor stub
    const submit = () => !document.dispatchEvent(new CustomEvent('flows:booking.submit', { detail: { date: '2030-01-15', guests: 2 }, cancelable: true }));
    expect(submit()).toBe(false);
    const release = scopeFlows('booking/');
    expect(!document.dispatchEvent(new CustomEvent('flows:booking.confirm', { detail: {}, cancelable: true }))).toBe(true); // heard, rejected as invalid
    release();
    expect(submit()).toBe(false);
    expect(store.getState().flows.byEvent['booking.confirm']).toMatchObject({ status: 'invalid' });
    expect(reported).toHaveBeenCalledWith('[monitor]', expect.anything(), expect.objectContaining({ status: 'invalid', event: 'booking.confirm' }));
  });
});
