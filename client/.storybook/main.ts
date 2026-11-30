import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../src');

/**
 * Storybook on the Vite builder (it reuses vite.config.ts: the React plugin and PostCSS/Tailwind).
 * Stories live next to their component: `src/components/**\/<Name>.stories.tsx`.
 */
const config: StorybookConfig = {
  framework: { name: '@storybook/react-vite', options: {} },
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal(viteConfig) {
    return {
      ...viteConfig,
      resolve: {
        ...viteConfig.resolve,
        alias: [
          // Stories never talk to the real server or Firebase: the API client is the in-memory fake.
          { find: /^@\/infra\/apiClient$/, replacement: path.join(src, 'storybook/fakeApi.ts') },
          { find: '@', replacement: src },
        ],
      },
      build: {
        ...viteConfig.build,
        // The app's vendor chunking (vite.config.ts) is for the app bundle, not for Storybook.
        rollupOptions: { ...viteConfig.build?.rollupOptions, output: undefined },
      },
    };
  },
};

export default config;
