import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';
import { tokenColors, tokenFonts, tokenRadius, tokenSpacing } from './src/tokens/tailwind.gen';

export default {
  // One light theme. `class` keeps any `dark:` utility inert instead of following the OS setting.
  darkMode: ['class'],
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
      fontFamily: tokenFonts,
      spacing: tokenSpacing,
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
