import type { Preview } from '@storybook/react-vite';
import '../src/index.css';
import { withAppProviders, withFlowEvents } from '../src/storybook/decorators';

/**
 * Global setup of every story: the app's stylesheet (tokens + Tailwind), the in-memory providers
 * and the `flows:*` event capture. The toolbar switches the language (he = RTL).
 */
const preview: Preview = {
  // The first decorator is the innermost: events are captured inside the providers.
  decorators: [withFlowEvents, withAppProviders],
  parameters: {
    layout: 'padded',
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  globalTypes: {
    locale: {
      description: 'Language',
      toolbar: { title: 'Language', icon: 'globe', items: ['en', 'he'], dynamicTitle: true },
    },
  },
  initialGlobals: { locale: 'en' },
};

export default preview;
