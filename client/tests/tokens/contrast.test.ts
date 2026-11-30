/**
 * Contrast of the design tokens. It reads the GENERATED css (src/tokens/tokens.gen.css), so it
 * tests what the browser gets. Thresholds (WCAG 2.x AA):
 *   • text on its surface          4.5:1
 *   • graphics and accents         3:1   (fills, the focus ring, form-field borders)
 *
 * Change a colour in src/tokens/tokens.json and this file tells you whether it is still readable.
 * A new pair a component renders belongs in TEXT_PAIRS or GRAPHIC_PAIRS below.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../../src/tokens/tokens.gen.css'), 'utf8');
const indexCss = readFileSync(resolve(__dirname, '../../src/index.css'), 'utf8');

const root = css.slice(css.indexOf(':root {') + ':root {'.length, css.lastIndexOf('}'));
const t: Record<string, string> = {};
for (const m of root.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) t[m[1]!] = m[2]!.trim();

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `"250 250 250"` (a channel variable) → `"#fafafa"`. */
function hexOf(channels: string): string {
  return `#${channels.split(' ').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}
/** Blend two hex colours (fg at opacity a over bg). */
function mix(fg: string, bg: string, a: number): string {
  const ch = (i: number) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0');
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}
const colour = (name: string) => hexOf(t[name]!);

const PALETTE = ['background', 'surface', 'muted', 'border', 'input', 'foreground', 'muted-foreground', 'accent', 'accent-foreground', 'destructive', 'destructive-foreground', 'ring'];

/** The shadcn variable → the palette colour it must be. */
const ALIASES: Record<string, string> = {
  '--background': 'background', '--foreground': 'foreground', '--card': 'surface', '--card-foreground': 'foreground',
  '--popover': 'surface', '--popover-foreground': 'foreground', '--primary': 'accent', '--primary-foreground': 'accent-foreground',
  '--secondary': 'muted', '--secondary-foreground': 'foreground', '--muted': 'muted', '--muted-foreground': 'muted-foreground',
  '--accent': 'muted', '--accent-foreground': 'foreground', '--destructive': 'destructive',
  '--destructive-foreground': 'destructive-foreground', '--border': 'border', '--input': 'input', '--ring': 'ring',
};

/** Text and the surfaces the components put it on: 4.5:1. */
const TEXT_PAIRS: Array<[string, string[]]> = [
  ['--foreground', ['--background', '--card', '--popover', '--muted', '--accent', '--secondary']],
  ['--card-foreground', ['--card']],
  ['--popover-foreground', ['--popover']],
  ['--muted-foreground', ['--background', '--card', '--muted', '--accent']],
  ['--primary-foreground', ['--primary']],
  ['--secondary-foreground', ['--secondary']],
  ['--accent-foreground', ['--accent']],
  ['--destructive-foreground', ['--destructive']],
  // The accent and the destructive colour are also used AS text (links, error messages).
  ['--primary', ['--background', '--card', '--muted']],
  ['--destructive', ['--background', '--card']],
];

/** Fills, the focus ring and form-field borders against what is behind them: 3:1. */
const GRAPHIC_PAIRS: Array<[string, string[]]> = [
  ['--primary', ['--background', '--card', '--muted']],
  ['--destructive', ['--background', '--card']],
  ['--ring', ['--background', '--card', '--muted']],
  ['--input', ['--background', '--card']],
];

describe('palette', () => {
  it('is one light theme: a single :root block, no dark block, no theme attribute', () => {
    expect(css.match(/:root/g)).toHaveLength(1);
    expect(root).toContain('color-scheme: light;');
    expect(css).not.toMatch(/prefers-color-scheme|data-theme|\.dark\b/);
  });

  it.each(PALETTE)('--color-%s is a 6-digit hex colour', (name) => {
    expect(t[`--color-${name}`], name).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it('has exactly one accent', () => {
    expect(Object.keys(t).filter((name) => /^--color-accent(?!-foreground)/.test(name))).toEqual(['--color-accent']);
  });

  it('the overlay is translucent', () => {
    expect(t['--color-overlay']).toMatch(/^rgba\(\d+, \d+, \d+, 0?\.\d+\)$/);
    expect(t['--overlay']).toBe('var(--color-overlay)');
  });
});

describe('shadcn variables', () => {
  it.each(Object.entries(ALIASES))('%s is the RGB channels of the palette colour %s', (name, source) => {
    expect(t[name], name).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
    expect(colour(name)).toBe(t[`--color-${source}`]!.toLowerCase());
  });
});

describe('contrast', () => {
  it.each(TEXT_PAIRS)('text %s meets 4.5:1 on its surfaces', (fg, surfaces) => {
    for (const bg of surfaces) expect(ratio(colour(fg), colour(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GRAPHIC_PAIRS)('graphic %s meets 3:1 on what is behind it', (fg, surfaces) => {
    for (const bg of surfaces) expect(ratio(colour(fg), colour(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
  });

  it('button text stays readable on the hover fills (bg-primary/90, bg-destructive/90)', () => {
    for (const fill of ['--primary', '--destructive']) {
      const hover = mix(colour(fill), colour('--background'), 0.9);
      expect(ratio(colour(`${fill}-foreground`), hover), `${fill}/90`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('fonts, spacing and radius', () => {
  it('uses system font stacks that end in a generic family', () => {
    expect(t['--font-sans']).toMatch(/^system-ui, .*sans-serif$/);
    expect(t['--font-mono']).toMatch(/^ui-monospace, .*monospace$/);
  });

  it('has the spacing scale in quarter-rem steps', () => {
    expect([t['--space-0'], t['--space-0-5'], t['--space-1'], t['--space-4'], t['--space-16']]).toEqual(['0', '0.125rem', '0.25rem', '1rem', '4rem']);
  });

  it('has the radius scale, ascending', () => {
    const rem = ['sm', 'md', 'lg', 'xl'].map((name) => parseFloat(t[`--radius-${name}`]!));
    expect(rem).toEqual([...rem].sort((a, b) => a - b));
    expect(new Set(rem).size).toBe(4);
    expect(t['--radius-full']).toBe('9999px');
  });
});

describe('css hygiene', () => {
  it('index.css imports the generated tokens and has no colour literal of its own', () => {
    expect(indexCss).toContain("@import './tokens/tokens.gen.css';");
    expect(indexCss.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g)).toBeNull();
  });
});
