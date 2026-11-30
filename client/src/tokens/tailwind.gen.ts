// GENERATED FILE - DO NOT EDIT.
// Source: client/src/tokens/tokens.json.
// Regenerate with `npm run tokens`; `npm run tokens:check` fails when this file is stale.

/**
 * Tailwind `theme.extend.colors`.
 *   • shadcn names (`bg-background`, `text-muted-foreground`, `bg-primary/90`): opacity modifiers work.
 *   • `norn-*` (`text-norn-gold-text`, `bg-norn-added-tint`): the palette itself. No opacity modifiers:
 *     the tints are the translucent versions.
 */
export const tokenColors = {
  background: 'rgb(var(--background) / <alpha-value>)',
  foreground: 'rgb(var(--foreground) / <alpha-value>)',
  card: { DEFAULT: 'rgb(var(--card) / <alpha-value>)', foreground: 'rgb(var(--card-foreground) / <alpha-value>)' },
  popover: { DEFAULT: 'rgb(var(--popover) / <alpha-value>)', foreground: 'rgb(var(--popover-foreground) / <alpha-value>)' },
  primary: { DEFAULT: 'rgb(var(--primary) / <alpha-value>)', foreground: 'rgb(var(--primary-foreground) / <alpha-value>)' },
  secondary: { DEFAULT: 'rgb(var(--secondary) / <alpha-value>)', foreground: 'rgb(var(--secondary-foreground) / <alpha-value>)' },
  muted: { DEFAULT: 'rgb(var(--muted) / <alpha-value>)', foreground: 'rgb(var(--muted-foreground) / <alpha-value>)' },
  accent: { DEFAULT: 'rgb(var(--accent) / <alpha-value>)', foreground: 'rgb(var(--accent-foreground) / <alpha-value>)' },
  destructive: { DEFAULT: 'rgb(var(--destructive) / <alpha-value>)', foreground: 'rgb(var(--destructive-foreground) / <alpha-value>)' },
  border: 'rgb(var(--border) / <alpha-value>)',
  input: 'rgb(var(--input) / <alpha-value>)',
  ring: 'rgb(var(--ring) / <alpha-value>)',
  norn: {
    bg: 'var(--bg)',
    panel: 'var(--panel)',
    'panel-2': 'var(--panel-2)',
    line: 'var(--line)',
    text: 'var(--text)',
    dim: 'var(--dim)',
    gold: 'var(--gold)',
    'gold-text': 'var(--gold-text)',
    added: 'var(--added)',
    'added-text': 'var(--added-text)',
    changed: 'var(--changed)',
    'changed-text': 'var(--changed-text)',
    error: 'var(--error)',
    'error-text': 'var(--error-text)',
    'on-error': 'var(--on-error)',
    'moved-text': 'var(--moved-text)',
    'gold-tint': 'var(--gold-tint)',
    'added-tint': 'var(--added-tint)',
    'changed-tint': 'var(--changed-tint)',
    'error-tint': 'var(--error-tint)',
    focus: 'var(--focus)',
    halo: 'var(--halo)',
    shadow: 'var(--shadow)',
    scrim: 'var(--scrim)',
  },
} as const;

/** Tailwind `theme.extend.borderRadius`. */
export const tokenRadius = {
  lg: 'var(--radius)',
  md: 'calc(var(--radius) - 2px)',
  sm: 'calc(var(--radius) - 4px)',
} as const;
