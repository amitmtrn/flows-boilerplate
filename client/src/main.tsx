import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './i18n/config';
import { emitOnDocument } from '@/events/emitter';
import { buildPorts } from '@/infra/ports';
import { queryClient } from '@/infra/queryClient';
import { router } from '@/router';
import { store } from '@/store';
import { getRunTarget, startDomTrigger } from '@/triggers/dom';

/**
 * UI flows runtime, started ONCE and outside React (StrictMode-safe):
 *   ports (frozen on `new Flows({ ports })`) → flows registered from the glob → dom trigger.
 * Components dispatch `flows:<domain>.<verb>` events; the trigger runs the matching flow.
 */
const ports = buildPorts({ store, queryClient, navigate: (to) => router.navigate(to as never), getRunTarget });

const runtime = startDomTrigger({
  ports,
  modules: import.meta.glob('./flows/**/*.ts', { eager: true }),
  base: './flows',
});

// HMR: no listener (and no running flow) of the old module is left behind.
import.meta.hot?.dispose(runtime.stop);

createRoot(document.getElementById('root')!).render(<App />);

// Boot command: `app/init` re-attaches to a confirmation job that a reload interrupted.
emitOnDocument('app.boot', {});
