/** The tokens generator (scripts/tokens.mjs): the committed output is fresh, and bad input is refused. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import tokens from '@/tokens/tokens.json';
import { CSS_FILE, TAILWIND_FILE, renderCss, renderTailwind, resolveTokens } from '../../scripts/tokens.mjs';
import { tokenColors, tokenRadius } from '@/tokens/tailwind.gen';

describe('tokens generator', () => {
  it('tokens.gen.css and tailwind.gen.ts on disk match tokens.json (run `npm run tokens`)', () => {
    expect(readFileSync(CSS_FILE, 'utf8')).toBe(renderCss(tokens));
    expect(readFileSync(TAILWIND_FILE, 'utf8')).toBe(renderTailwind(tokens));
  });

  it('is deterministic and carries the do-not-edit header', () => {
    expect(renderCss(tokens)).toBe(renderCss(JSON.parse(JSON.stringify(tokens))));
    expect(renderCss(tokens)).toContain('GENERATED FILE - DO NOT EDIT.');
    expect(renderTailwind(tokens).startsWith('// GENERATED FILE - DO NOT EDIT.')).toBe(true);
  });

  it('tokens.json is in the design tokens format: typed groups, $value, light and dark per colour', () => {
    expect(tokens.color.$type).toBe('color');
    expect(tokens.shadcn.$type).toBe('color');
    expect(tokens.radius.$type).toBe('dimension');
    const model = resolveTokens(tokens);
    for (const name of ['bg', 'panel', 'panel-2', 'line', 'text', 'dim', 'gold', 'gold-text', 'added', 'added-text', 'added-tint',
      'changed', 'changed-text', 'changed-tint', 'error', 'error-text', 'error-tint', 'on-error', 'moved-text', 'focus', 'halo']) {
      const token = model.palette.find((p: { name: string }) => p.name === name);
      expect(token, name).toMatchObject({ light: expect.any(String), dark: expect.any(String) });
    }
  });

  it('the Tailwind extension exposes the shadcn names with alpha and the palette under norn-*', () => {
    expect(tokenColors.primary).toEqual({ DEFAULT: 'rgb(var(--primary) / <alpha-value>)', foreground: 'rgb(var(--primary-foreground) / <alpha-value>)' });
    expect(tokenColors.border).toBe('rgb(var(--border) / <alpha-value>)');
    expect(tokenColors.norn['gold-text']).toBe('var(--gold-text)');
    expect(tokenRadius.lg).toBe('var(--radius)');
  });

  it('refuses a colour without a dark value, a broken alias and an alias of a translucent colour', () => {
    const copy = () => JSON.parse(JSON.stringify(tokens));
    const noDark = copy(); delete noDark.color.bg.$extensions;
    expect(() => renderCss(noDark)).toThrow(/color\.bg/);
    const broken = copy(); broken.shadcn.ring.$value = '{color.nope}';
    expect(() => renderCss(broken)).toThrow(/shadcn\.ring/);
    const translucent = copy(); translucent.shadcn.ring.$value = '{color.halo}';
    expect(() => renderCss(translucent)).toThrow(/not a 6-digit hex/);
  });
});
