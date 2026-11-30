import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig(() => ({
  server: {
    host: '::',
    port: 8080,
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Firebase alone is ~450 kB. Splitting the big, rarely-changing vendors into their own
        // chunks keeps them cached across app deploys instead of invalidating on every release.
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-firebase': ['firebase/app', 'firebase/auth'],
          'vendor-state': ['@reduxjs/toolkit', 'react-redux', '@tanstack/react-query'],
          'vendor-i18n': ['i18next', 'react-i18next'],
          // The UI-flows runtime in its own chunk: `npm run size` checks its gzip size against a budget.
          'vendor-flows': ['@codeinkit/flows/core', '@codeinkit/dom-trigger', '@codeinkit/flows-hoa'],
        },
      },
    },
  },
}));
