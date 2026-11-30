/**
 * Builds the ports object for `new Flows({ ports })`. Called once, from main.tsx.
 * The framework deep-freezes the result: every port is a plain object of functions that close
 * over its dependency (the store, the QueryClient, the router), so freezing them is safe.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { AppStore } from '@/store';
import { authFetch } from './authFetch';
import { createCachePort } from './cachePort';
import { serverRoutes } from './contracts.gen';
import { createAppDomPort, type DomPortOptions } from './domPort';
import { createNavPort } from './navPort';
import { createClockPort, createIdsPort, createLogPort, createMonitorPort } from './runtimePorts';
import { createServerPort } from './serverPort';
import { createStoragePort } from './storagePort';
import { createStorePort } from './storePort';
import { createToastPort } from './toastPort';
import type { Ports } from './unsafe';

export interface PortDeps {
  store: AppStore;
  queryClient: QueryClient;
  /** `router.navigate` of the data router. */
  navigate: (to: string | number) => unknown;
  getRunTarget?: DomPortOptions['getRunTarget'];
}

export function buildPorts(deps: PortDeps): Ports {
  const clock = createClockPort();

  return {
    store: createStorePort(deps.store),
    cache: createCachePort(deps.queryClient),
    server: createServerPort({ request: authFetch, routes: serverRoutes, clock }),
    dom: createAppDomPort({ getRunTarget: deps.getRunTarget }),
    nav: createNavPort(deps.navigate),
    toast: createToastPort(),
    storage: createStoragePort(),
    clock,
    ids: createIdsPort(),
    log: createLogPort({ debug: import.meta.env.DEV }),
    monitor: createMonitorPort(),
  };
}
