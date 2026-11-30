/**
 * Contrast of the Norn Thread palette, ported from Skuld's web/tests/contrast.test.ts with the
 * same thresholds: 4.5:1 for text, 3:1 for graphics, `--on-error` on `--error` 4.5:1.
 *
 * It reads the GENERATED css (src/tokens/tokens.gen.css), so it tests what the browser gets.
 * Not ported: the map-layer and syntax colours (not part of this palette) and Skuld's global
 * `:focus-visible` rule (here the focus ring is Tailwind's `ring-ring`, checked below).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../../src/tokens/tokens.gen.css'), 'utf8');
const indexCss = readFileSync(resolve(__dirname, '../../src/index.css'), 'utf8');

/** Returns the declaration text of the first rule whose selector starts with `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`rule not found: ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}
function tokens(decls: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of decls.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

const light = tokens(rule(':root'));
const dark = tokens(rule(':root[data-theme="dark"]'));
const mediaStart = css.indexOf('@media (prefers-color-scheme: dark)');
const mediaBlock = css.slice(mediaStart, css.indexOf(':root[data-theme="dark"] {'));
const darkMedia = tokens(mediaBlock);

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `"244 239 228"` (a shadcn channel variable) → `"#f4efe4"`. */
function hexOf(channels: string): string {
  return `#${channels.split(' ').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}
/** Composite an rgba() token over an opaque hex background. */
function over(rgba: string, bg: string): string {
  const m = rgba.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (!m) throw new Error(`not rgba: ${rgba}`);
  const a = Number(m[4]);
  const ch = (i: number, v: number) => Math.round(v * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0');
  return `#${ch(1, +m[1]!)}${ch(3, +m[2]!)}${ch(5, +m[3]!)}`;
}
/** Blend two hex colours (fg at opacity a over bg). */
function mix(fg: string, bg: string, a: number): string {
  const ch = (i: number) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0');
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}

const TEXT = ['--text', '--dim', '--gold-text', '--added-text', '--changed-text', '--error-text', '--moved-text'];
const GRAPHICS = ['--gold', '--added', '--changed', '--error'];
const SURFACES = ['--bg', '--panel', '--panel-2'];
const CHIPS: Array<[string, string]> = [['--gold-text', '--gold-tint'], ['--added-text', '--added-tint'], ['--changed-text', '--changed-tint'], ['--error-text', '--error-tint']];
const PALETTES = [['light', light], ['dark', dark]] as const;

describe.each(PALETTES)('%s palette contrast', (_name, t) => {
  it('defines only 6-digit hex values for the colours under test', () => {
    for (const k of [...TEXT, ...GRAPHICS, ...SURFACES, '--on-error', '--focus']) expect(t[k], k).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
  it.each(TEXT)('%s meets 4.5:1 on bg, panel and panel-2', (k) => {
    for (const bg of SURFACES) expect(ratio(t[k]!, t[bg]!), `${k} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it.each(GRAPHICS)('%s meets 3:1 on bg', (k) => {
    expect(ratio(t[k]!, t['--bg']!), k).toBeGreaterThanOrEqual(3);
  });
  it('on-error text meets 4.5:1 on the error fill', () => {
    expect(ratio(t['--on-error']!, t['--error']!)).toBeGreaterThanOrEqual(4.5);
  });
  it('defines the semantic tokens', () => {
    for (const k of ['--focus', '--halo', '--gold-tint', '--added-tint', '--changed-tint', '--error-tint', '--shadow', '--scrim']) expect(t[k], k).toBeTruthy();
  });
});

describe.each(PALETTES)('%s component pairs', (_name, t) => {
  it.each(CHIPS)('chip/badge text %s on %s over every surface meets 4.5:1', (fg, tint) => {
    for (const bg of SURFACES) expect(ratio(t[fg]!, over(t[tint]!, t[bg]!)), `${fg} on ${tint} over ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it('--text and --dim on the tints meet 4.5:1', () => {
    for (const fg of ['--text', '--dim']) for (const [, tint] of CHIPS) for (const bg of SURFACES) {
      expect(ratio(t[fg]!, over(t[tint]!, t[bg]!)), `${fg} on ${tint} over ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('primary buttons (--bg on a --text fill) meet 4.5:1, including at 0.8 opacity', () => {
    expect(ratio(t['--bg']!, t['--text']!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(mix(t['--bg']!, t['--text']!, 0.8), t['--text']!)).toBeGreaterThanOrEqual(4.5);
  });
  it('the focus ring meets 3:1 on every surface and on the tints', () => {
    for (const bg of SURFACES) expect(ratio(t['--focus']!, t[bg]!), `focus on ${bg}`).toBeGreaterThanOrEqual(3);
    for (const [, tint] of CHIPS) expect(ratio(t['--focus']!, over(t[tint]!, t['--panel']!)), `focus on ${tint}`).toBeGreaterThanOrEqual(3);
  });
  it('UI strokes (gold/added/changed/error) meet 3:1 on every surface', () => {
    for (const k of GRAPHICS) for (const bg of SURFACES) expect(ratio(t[k]!, t[bg]!), `${k} on ${bg}`).toBeGreaterThanOrEqual(3);
  });
});

// The pairs the existing shadcn components render: every one must stay readable in both themes.
const SHADCN_TEXT: Array<[string, string[]]> = [
  ['--foreground', ['--background', '--card', '--popover', '--muted', '--accent', '--secondary']],
  ['--card-foreground', ['--card']],
  ['--popover-foreground', ['--popover']],
  ['--muted-foreground', ['--background', '--card', '--muted', '--accent']],
  ['--primary-foreground', ['--primary']],
  ['--secondary-foreground', ['--secondary']],
  ['--accent-foreground', ['--accent']],
  ['--destructive-foreground', ['--destructive']],
];

describe.each(PALETTES)('%s shadcn variables', (_name, t) => {
  it('are RGB channels of the Norn Thread token they alias', () => {
    const alias: Record<string, string> = {
      '--background': '--bg', '--foreground': '--text', '--card': '--panel', '--popover': '--panel', '--primary': '--text',
      '--primary-foreground': '--bg', '--secondary': '--panel-2', '--muted': '--panel-2', '--muted-foreground': '--dim',
      '--accent': '--panel-2', '--destructive': '--error', '--destructive-foreground': '--on-error', '--border': '--line',
      '--input': '--line', '--ring': '--focus',
    };
    for (const [name, source] of Object.entries(alias)) {
      expect(t[name], name).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
      expect(hexOf(t[name]!), `${name} = ${source}`).toBe(t[source]!.toLowerCase());
    }
  });
  it.each(SHADCN_TEXT)('%s meets 4.5:1 on its surfaces', (fg, surfaces) => {
    for (const bg of surfaces) expect(ratio(hexOf(t[fg]!), hexOf(t[bg]!)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it('the ring and the destructive fill meet 3:1 on the page and on a card', () => {
    for (const k of ['--ring', '--destructive']) for (const bg of ['--background', '--card']) {
      expect(ratio(hexOf(t[k]!), hexOf(t[bg]!)), `${k} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('palette values', () => {
  it('uses the Norn Thread brand colours', () => {
    expect(dark['--bg']).toBe('#0E0F1C');
    expect(dark['--gold']).toBe('#E2B04A');
    expect(light['--bg']).toBe('#F4EFE4');
    expect(light['--gold']).toBe('#A8721C');
    expect(light['--gold-text']).toBe('#8A5C12');
  });
  it('declares the colour scheme of each block', () => {
    expect(rule(':root')).toContain('color-scheme: light;');
    expect(rule(':root[data-theme="dark"]')).toContain('color-scheme: dark;');
  });
});

describe('the two dark blocks', () => {
  it('prefers-color-scheme: dark applies unless data-theme="light"', () => {
    expect(mediaBlock).toContain(':root:not([data-theme="light"]) {');
  });
  it('are identical: same variables, same values, same order', () => {
    expect(Object.keys(dark).length).toBeGreaterThan(40);
    expect(Object.entries(darkMedia)).toEqual(Object.entries(dark));
  });
  it('redefine every colour variable of the light block', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).filter((k) => k !== '--radius').sort());
  });
});

describe('css hygiene', () => {
  it('index.css imports the generated tokens and has no colour literal of its own', () => {
    expect(indexCss).toContain("@import './tokens/tokens.gen.css';");
    expect(indexCss.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g)).toBeNull();
  });
});
