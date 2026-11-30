import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { eslintLayerConfigs } from './scripts/uiLayers.mjs';

export default tseslint.config(
  { ignores: ['dist', 'android', 'ios', 'storybook-static'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    // shadcn primitives colocate their cva variant maps (and sonner its `toast` helper) with the
    // component by design. That trips the Fast Refresh heuristic without actually breaking HMR
    // for anything a developer edits by hand, so the rule is off for the atoms layer only.
    files: ['src/components/atoms/**/*.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    // A story file exports its meta and its stories: not components, and never hot-reloaded alone.
    files: ['src/**/*.stories.tsx', 'src/storybook/**/*.tsx', '.storybook/**/*.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  // Layer boundaries (UI-001..004, UI-007, UIF-001), generated from the same table the UI ratchet
  // scanner uses (scripts/uiLayers.mjs, tests/architecture.test.ts).
  ...eslintLayerConfigs(),
);
