/** The `store` port: the RTK store, narrowed to dispatch + select. */
import type { AppStore } from '@/store';
import type { Ports } from './unsafe';

export function createStorePort(store: Pick<AppStore, 'dispatch' | 'getState'>): Ports['store'] {
  return {
    dispatch: (action) => { store.dispatch(action); },
    select: (selector) => selector(store.getState()),
  };
}
