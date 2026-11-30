import react from '@vitejs/plugin-react-swc';
import path from 'path';
import { defineConfig } from 'vitest/config';

/**
 * Offline unit tests (no network, no Firebase, no server).
 * Flows, actions, lib and infra run in plain Node, which is the point of keeping them free of
 * `document` / `window`. Only the organism test opts into jsdom, with a
 * `// @vitest-environment jsdom` comment at the top of the file.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // The server's aliases, only so tests/contracts/server.test.ts can load the server flow
      // files and regenerate the contract from them.
      '@actions': path.resolve(__dirname, '../server/src/actions'),
      '@lib': path.resolve(__dirname, '../server/src/lib'),
      '@infra': path.resolve(__dirname, '../server/src/infra'),
      '@type': path.resolve(__dirname, '../server/src/types'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
