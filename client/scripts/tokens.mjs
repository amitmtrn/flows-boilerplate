#!/usr/bin/env node
/**
 * Design tokens generator.
 *
 * Source:  src/tokens/tokens.json (W3C Design Tokens format: `$value`, `$type`, groups; the dark
 *          value of a colour is `$extensions["com.codeinkit.modes"].dark`).
 * Output:  src/tokens/tokens.gen.css    CSS variables: light on `:root`, dark for
 *                                       `prefers-color-scheme: dark` (unless `data-theme="light"`)
 *                                       and for `data-theme="dark"`. Both dark blocks are identical.
 *          src/tokens/tailwind.gen.ts   the Tailwind theme extension (colours and radius).
 *
 * Run (from client/):   npm run tokens          write both files
 *                       npm run tokens:check    exit 1 when a file on disk is stale (CI)
 *
 * Plain Node, no dependencies. The render functions are exported for tests/tokens/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TOKENS_FILE = path.resolve(HERE, '../src/tokens/tokens.json');
export const CSS_FILE = path.resolve(HERE, '../src/tokens/tokens.gen.css');
export const TAILWIND_FILE = path.resolve(HERE, '../src/tokens/tailwind.gen.ts');

const MODES = 'com.codeinkit.modes';
const HEX = /^#[0-9A-Fa-f]{6}$/;
const ALIAS = /^\{([a-z0-9-]+)\.([a-z0-9-]+)\}$/;

const HEADER = [
  'GENERATED FILE - DO NOT EDIT.',
  'Source: client/src/tokens/tokens.json.',
  'Regenerate with `npm run tokens`; `npm run tokens:check` fails when this file is stale.',
];

/** The tokens of a group, in file order (keys starting with `$` are the group's own metadata). */
function entries(group) {
  return Object.entries(group ?? {}).filter(([name]) => !name.startsWith('$'));
}

/** `"#F4EFE4"` → `"244 239 228"`: space-separated channels for `rgb(var(--x) / <alpha-value>)`. */
function channels(hex, where) {
  if (!HEX.test(hex)) throw new Error(`${where}: "${hex}" is not a 6-digit hex colour, so it has no RGB channels`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
}

/**
 * The resolved model:
 *   palette   [{ name, light, dark }]          the Norn Thread colours, as written
 *   semantic  [{ name, ref, light, dark }]     the shadcn variables, as RGB channels of `ref`
 *   radius    string
 */
export function resolveTokens(tokens) {
  const palette = entries(tokens.color).map(([name, token]) => {
    const dark = token.$extensions?.[MODES]?.dark;
    if (typeof token.$value !== 'string' || typeof dark !== 'string') throw new Error(`color.${name}: needs a $value (light) and a ${MODES}.dark value`);
    return { name, light: token.$value, dark };
  });
  const byName = new Map(palette.map((p) => [p.name, p]));

  const semantic = entries(tokens.shadcn).map(([name, token]) => {
    const match = ALIAS.exec(token.$value);
    const target = match && match[1] === 'color' ? byName.get(match[2]) : undefined;
    if (!target) throw new Error(`shadcn.${name}: "${token.$value}" must be an alias of a colour token, like "{color.bg}"`);
    if (byName.has(name)) throw new Error(`shadcn.${name}: the name is already a colour token`);
    return { name, ref: target.name, light: channels(target.light, `shadcn.${name} (light)`), dark: channels(target.dark, `shadcn.${name} (dark)`) };
  });

  if (typeof tokens.radius?.$value !== 'string') throw new Error('radius: needs a $value');
  return { palette, semantic, radius: tokens.radius.$value };
}

function declarations(model, mode, indent) {
  return [
    `${indent}color-scheme: ${mode};`,
    ...model.palette.map((p) => `${indent}--${p.name}: ${p[mode]};`),
    ...model.semantic.map((s) => `${indent}--${s.name}: ${s[mode]}; /* ${s.ref} */`),
    ...(mode === 'light' ? [`${indent}--radius: ${model.radius};`] : []),
  ];
}

export function renderCss(tokens) {
  const model = resolveTokens(tokens);
  return [
    '/*',
    ...HEADER.map((line) => ` * ${line}`),
    ' *',
    ' * Norn Thread colours are written as they are (`var(--gold)`). The shadcn variables are RGB',
    ' * channels of the colour named in the comment, for `rgb(var(--primary) / <alpha-value>)`.',
    ' */',
    ':root {',
    ...declarations(model, 'light', '  '),
    '}',
    '@media (prefers-color-scheme: dark) {',
    '  :root:not([data-theme="light"]) {',
    ...declarations(model, 'dark', '    '),
    '  }',
    '}',
    ':root[data-theme="dark"] {',
    ...declarations(model, 'dark', '  '),
    '}',
    '',
  ].join('\n');
}

export function renderTailwind(tokens) {
  const model = resolveTokens(tokens);
  const names = new Set(model.semantic.map((s) => s.name));
  const channel = (name) => `'rgb(var(--${name}) / <alpha-value>)'`;
  const key = (name) => (/^[a-z][a-zA-Z0-9]*$/.test(name) ? name : `'${name}'`);

  // `card` + `card-foreground` → card: { DEFAULT, foreground }, the shape shadcn components expect.
  const semantic = [];
  for (const { name } of model.semantic) {
    if (name.endsWith('-foreground') && names.has(name.slice(0, -'-foreground'.length))) continue;
    semantic.push(names.has(`${name}-foreground`)
      ? `  ${key(name)}: { DEFAULT: ${channel(name)}, foreground: ${channel(`${name}-foreground`)} },`
      : `  ${key(name)}: ${channel(name)},`);
  }

  return [
    ...HEADER.map((line) => `// ${line}`),
    '',
    '/**',
    ' * Tailwind `theme.extend.colors`.',
    ' *   • shadcn names (`bg-background`, `text-muted-foreground`, `bg-primary/90`): opacity modifiers work.',
    ' *   • `norn-*` (`text-norn-gold-text`, `bg-norn-added-tint`): the palette itself. No opacity modifiers:',
    ' *     the tints are the translucent versions.',
    ' */',
    'export const tokenColors = {',
    ...semantic,
    '  norn: {',
    ...model.palette.map((p) => `    ${key(p.name)}: 'var(--${p.name})',`),
    '  },',
    '} as const;',
    '',
    '/** Tailwind `theme.extend.borderRadius`. */',
    'export const tokenRadius = {',
    "  lg: 'var(--radius)',",
    "  md: 'calc(var(--radius) - 2px)',",
    "  sm: 'calc(var(--radius) - 4px)',",
    '} as const;',
    '',
  ].join('\n');
}

function main() {
  const tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));
  const outputs = [[CSS_FILE, renderCss(tokens)], [TAILWIND_FILE, renderTailwind(tokens)]];
  const relative = (file) => path.relative(path.resolve(HERE, '../..'), file);

  if (process.argv.includes('--check')) {
    const stale = outputs.filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text);
    for (const [file] of stale) console.error(`✖ ${relative(file)} is stale. Run \`npm run tokens\` (in client/) and commit the result.`);
    if (stale.length) process.exit(1);
    for (const [file] of outputs) console.log(`✔ ${relative(file)} is up to date`);
    return;
  }

  for (const [file, text] of outputs) {
    fs.writeFileSync(file, text);
    console.log(`✔ wrote ${relative(file)}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
