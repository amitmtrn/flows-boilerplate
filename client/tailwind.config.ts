import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';
import { tokenColors, tokenRadius } from './src/tokens/tailwind.gen';

export default {
  // Same mechanism as tokens.gen.css: the system setting unless `data-theme="light"`, or `data-theme="dark"`.
  darkMode: ['variant', [
    '@media (prefers-color-scheme: dark) { &:not([data-theme="light"] *) }',
    '&:is([data-theme="dark"] *)',
  ]],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  prefix: '',
  theme: {
    container: {
      center: true,
      padding: '1.5rem',
      screens: { '2xl': '1400px' },
    },
    extend: {
      // Generated from src/tokens/tokens.json (`npm run tokens`): never add a colour by hand.
      colors: tokenColors,
      borderRadius: tokenRadius,
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [animate],
} satisfies Config;
