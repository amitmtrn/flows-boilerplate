/** The tokens generator (scripts/tokens.mjs): the committed output is fresh, and bad input is refused. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import tokens from '@/tokens/tokens.json';
import { CSS_FILE, TAILWIND_FILE, renderCss, renderTailwind, resolveTokens } from '../../scripts/tokens.mjs';
import { tokenColors, tokenFonts, tokenRadius, tokenSpacing } from '@/tokens/tailwind.gen';

const copy = () => JSON.parse(JSON.stringify(tokens));

describe('tokens generator', () => {
  it('tokens.gen.css and tailwind.gen.ts on disk match tokens.json (run `npm run tokens`)', () => {
    expect(readFileSync(CSS_FILE, 'utf8')).toBe(renderCss(tokens));
    expect(readFileSync(TAILWIND_FILE, 'utf8')).toBe(renderTailwind(tokens));
  });

  it('is deterministic and carries the do-not-edit header', () => {
    expect(renderCss(tokens)).toBe(renderCss(copy()));
    expect(renderCss(tokens)).toContain('GENERATED FILE - DO NOT EDIT.');
    expect(renderTailwind(tokens).startsWith('// GENERATED FILE - DO NOT EDIT.')).toBe(true);
  });

  it('tokens.json is in the design tokens format: typed groups with $value tokens', () => {
    expect([tokens.color.$type, tokens.shadcn.$type, tokens.font.$type, tokens.spacing.$type, tokens.radius.$type])
      .toEqual(['color', 'color', 'fontFamily', 'dimension', 'dimension']);
    const model = resolveTokens(tokens);
    expect(model.palette.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining([
      'background', 'surface', 'muted', 'border', 'foreground', 'muted-foreground', 'accent', 'accent-foreground', 'destructive', 'ring',
    ]));
    expect(model.fonts.map((f: { name: string }) => f.name)).toEqual(['sans', 'mono']);
    expect(model.radius.map((r: { name: string }) => r.name)).toEqual(['sm', 'md', 'lg', 'xl', 'full']);
  });

  it('the Tailwind extension exposes the shadcn names with alpha, the fonts, the spacing and the radius', () => {
    expect(tokenColors.primary).toEqual({ DEFAULT: 'rgb(var(--primary) / <alpha-value>)', foreground: 'rgb(var(--primary-foreground) / <alpha-value>)' });
    expect(tokenColors.border).toBe('rgb(var(--border) / <alpha-value>)');
    expect(tokenColors.overlay).toBe('var(--overlay)');
    expect(tokenFonts).toEqual({ sans: 'var(--font-sans)', mono: 'var(--font-mono)' });
    expect(tokenSpacing['0.5']).toBe('var(--space-0-5)');
    expect(tokenSpacing['4']).toBe('var(--space-4)');
    expect(tokenRadius).toMatchObject({ sm: 'var(--radius-sm)', lg: 'var(--radius-lg)', full: 'var(--radius-full)' });
  });

  it('a rebrand is a change of values: the output follows, the names stay', () => {
    const brand = copy();
    brand.color.accent.$value = '#7C3AED';
    brand.font.sans.$value = ['Inter', 'system-ui', 'sans-serif'];
    const css = renderCss(brand);
    expect(css).toContain('--color-accent: #7C3AED;');
    expect(css).toContain('--primary: 124 58 237; /* accent */');
    expect(css).toContain('--font-sans: Inter, system-ui, sans-serif;');
    expect(renderTailwind(brand)).toBe(renderTailwind(tokens));
  });

  it('refuses a broken alias, a token without a value and a bad name', () => {
    const broken = copy(); broken.shadcn.ring.$value = '{color.nope}';
    expect(() => renderCss(broken)).toThrow(/shadcn\.ring/);
    const empty = copy(); delete empty.color.background.$value;
    expect(() => renderCss(empty)).toThrow(/color\.background/);
    const named = copy(); named.radius['Extra Large'] = { $value: '1rem' };
    expect(() => renderCss(named)).toThrow(/radius\.Extra Large/);
    const font = copy(); font.font.sans.$value = 'Arial';
    expect(() => renderCss(font)).toThrow(/font\.sans/);
  });
});
