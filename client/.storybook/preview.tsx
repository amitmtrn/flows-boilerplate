import type { Preview } from '@storybook/react-vite';
import '../src/index.css';
import { withAppProviders, withFlowEvents } from '../src/storybook/decorators';

/**
 * Global setup of every story: the app's stylesheet (tokens + Tailwind), the in-memory providers
 * and the `flows:*` event capture. The toolbar switches the theme and the language (he = RTL).
 */
const preview: Preview = {
  // The first decorator is the innermost: events are captured inside the providers.
  decorators: [withFlowEvents, withAppProviders],
  parameters: {
    layout: 'padded',
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  globalTypes: {
    theme: {
      description: 'Colour theme',
      toolbar: { title: 'Theme', icon: 'mirror', items: ['system', 'light', 'dark'], dynamicTitle: true },
    },
    locale: {
      description: 'Language',
      toolbar: { title: 'Language', icon: 'globe', items: ['en', 'he'], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'system', locale: 'en' },
};

export default preview;
