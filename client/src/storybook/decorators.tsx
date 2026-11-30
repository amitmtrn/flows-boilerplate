/**
 * Storybook decorators (global, see .storybook/preview.tsx). Stories never reach the real
 * server, Firebase or the app's singletons: everything a component needs is an in-memory fake.
 *
 *   withAppProviders   fresh Redux store, fresh QueryClient, MemoryRouter, a fake auth session,
 *                      i18n, the theme and the fake API (see fakeApi.ts). Configure per story:
 *
 *                        parameters: { app: { route, auth, store, api } }
 *
 *   withFlowEvents     captures every `flows:*` event the story emits: listed in a small panel
 *                      under the story, logged to the Actions panel, and readable from play
 *                      functions with `capturedFlowEvents(canvasElement)`.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Action } from '@reduxjs/toolkit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Decorator } from '@storybook/react-vite';
import { ThemeProvider } from 'next-themes';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { action } from 'storybook/actions';
import { AuthContext, type AuthContextValue } from '@/contexts/authContext';
import i18n from '@/i18n/config';
import { createAppStore } from '@/store';
import { setFakeApi, type FakeRoutes } from './fakeApi';
import { account } from './fixtures';
import {
  CAPTURE_ATTRIBUTE, FLOW_EVENT_NAMES, FLOW_EVENT_PREFIX, capturedFlowEvents, clearFlowEvents, recordFlowEvent,
  type CapturedFlowEvent,
} from './flowEvents';

export interface AppParameters {
  /** Initial route of the MemoryRouter. Default `/`. */
  route?: string;
  /** The fake auth session. Default: signed in as the fixture account. */
  auth?: Partial<AuthContextValue>;
  /** Actions dispatched on the fresh store before the first render (flow status, optimistic rows). */
  store?: Action[];
  /** The in-memory server, see fakeApi.ts. */
  api?: FakeRoutes;
}

const signedIn: AuthContextValue = {
  status: 'authenticated',
  firebaseUser: null,
  account: account(),
  isConfigured: true,
  signIn: async () => undefined,
  signOut: async () => undefined,
};

function AppProviders({ app, theme, children }: { app: AppParameters; theme: string; children: ReactNode }) {
  // Built once per story mount, BEFORE the first child renders (queries start in that render).
  const [env] = useState(() => {
    setFakeApi(app.api);
    const store = createAppStore();
    for (const seed of app.store ?? []) store.dispatch(seed);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: 0 } } });
    return { store, queryClient };
  });

  return (
    <Provider store={env.store}>
      <QueryClientProvider client={env.queryClient}>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider attribute="data-theme" storageKey="storybook-theme" enableSystem forcedTheme={theme === 'system' ? undefined : theme}>
            <MemoryRouter initialEntries={[app.route ?? '/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <AuthContext.Provider value={{ ...signedIn, ...app.auth }}>
                {children}
              </AuthContext.Provider>
            </MemoryRouter>
          </ThemeProvider>
        </I18nextProvider>
      </QueryClientProvider>
    </Provider>
  );
}

export const withAppProviders: Decorator = (Story, context) => {
  const locale = (context.globals.locale as string | undefined) ?? 'en';
  if (i18n.language !== locale) void i18n.changeLanguage(locale);

  return (
    <AppProviders key={context.id} app={(context.parameters.app as AppParameters | undefined) ?? {}} theme={(context.globals.theme as string | undefined) ?? 'system'}>
      <Story />
    </AppProviders>
  );
};

const logAction = Object.fromEntries(FLOW_EVENT_NAMES.map((name) => [name, action(`${FLOW_EVENT_PREFIX}${name}`)]));

function FlowEventCapture({ storyId, children }: { storyId: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [events, setEvents] = useState<CapturedFlowEvent[]>([]);

  useEffect(() => {
    const element = root.current;
    if (!element) return undefined;

    // Events bubble to the document (that is where the dom trigger listens in the app). Only the
    // ones raised inside this story, or on the document itself (facts), are this story's.
    const listeners = FLOW_EVENT_NAMES.map((name) => {
      const listener = (event: Event) => {
        const target = event.target as Node | null;
        if (target !== document && !(target && element.contains(target))) return;
        const detail = (event as CustomEvent).detail as unknown;
        recordFlowEvent(element, storyId, { name, detail });
        setEvents(capturedFlowEvents(element));
        logAction[name]?.(detail);
      };
      document.addEventListener(`${FLOW_EVENT_PREFIX}${name}`, listener);
      return () => document.removeEventListener(`${FLOW_EVENT_PREFIX}${name}`, listener);
    });

    return () => {
      listeners.forEach((remove) => remove());
      clearFlowEvents(element);
    };
  }, [storyId]);

  return (
    <div ref={root} {...{ [CAPTURE_ATTRIBUTE]: storyId }}>
      {children}
      {events.length > 0 ? (
        <aside aria-label="flows events" className="mt-6 rounded-md border border-dashed border-norn-gold bg-norn-gold-tint p-3 font-mono text-xs text-foreground">
          <p className="mb-2 font-semibold text-norn-gold-text">{`${FLOW_EVENT_PREFIX}* events (${events.length})`}</p>
          <ol className="space-y-1">
            {events.map((event, index) => (
              <li key={index} data-flow-event={event.name}>
                <span className="font-semibold">{`${FLOW_EVENT_PREFIX}${event.name}`}</span>
                {' '}
                <span className="text-muted-foreground">{JSON.stringify(event.detail)}</span>
              </li>
            ))}
          </ol>
        </aside>
      ) : null}
    </div>
  );
}

export const withFlowEvents: Decorator = (Story, context) => (
  <FlowEventCapture key={context.id} storyId={context.id}>
    <Story />
  </FlowEventCapture>
);
