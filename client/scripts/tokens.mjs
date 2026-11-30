#!/usr/bin/env node
/**
 * Design tokens generator.
 *
 * Source:  src/tokens/tokens.json (W3C Design Tokens format: `$value`, `$type`, groups):
 *            color     the palette
 *            shadcn    the names shadcn/ui components use, as aliases of the palette
 *            font      font stacks
 *            spacing   spacing scale
 *            radius    corner radius scale
 * Output:  src/tokens/tokens.gen.css    the CSS variables, on `:root`
 *          src/tokens/tailwind.gen.ts   the Tailwind theme extension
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

const HEX = /^#[0-9A-Fa-f]{6}$/;
const ALIAS = /^\{([a-z0-9-]+)\.([a-z0-9-]+)\}$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const GENERIC_FAMILIES = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded'];

const HEADER = [
  'GENERATED FILE - DO NOT EDIT.',
  'Source: client/src/tokens/tokens.json.',
  'Regenerate with `npm run tokens`; `npm run tokens:check` fails when this file is stale.',
];

/** The tokens of a group, in file order (keys starting with `$` are the group's own metadata). */
function entries(group, groupName) {
  return Object.entries(group ?? {}).filter(([name]) => !name.startsWith('$')).map(([name, token]) => {
    if (!NAME.test(name)) throw new Error(`${groupName}.${name}: a token name is lowercase letters, digits and dashes`);
    if (token?.$value === undefined) throw new Error(`${groupName}.${name}: needs a $value`);
    return [name, token];
  });
}

/** `"#FAFAFA"` → `"250 250 250"`: space-separated channels for `rgb(var(--x) / <alpha-value>)`. */
function channels(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
}

/** `['system-ui', 'Segoe UI']` → `system-ui, "Segoe UI"`. */
function fontStack(value, where) {
  if (!Array.isArray(value) || value.length === 0 || value.some((family) => typeof family !== 'string')) throw new Error(`${where}: a fontFamily $value is a list of family names`);
  return value.map((family) => (GENERIC_FAMILIES.includes(family) || /^[a-zA-Z-]+$/.test(family) ? family : `"${family}"`)).join(', ');
}

/**
 * The resolved model:
 *   palette   [{ name, value }]                   --color-<name>
 *   semantic  [{ name, ref, value, opaque }]      --<name>: RGB channels of an opaque colour (else the colour itself)
 *   fonts     [{ name, value }]                   --font-<name>
 *   spacing   [{ name, key, value }]              --space-<name>; `key` is the Tailwind key ("0-5" → "0.5")
 *   radius    [{ name, value }]                   --radius-<name>
 */
export function resolveTokens(tokens) {
  const palette = entries(tokens.color, 'color').map(([name, token]) => {
    if (typeof token.$value !== 'string') throw new Error(`color.${name}: a colour $value is a string`);
    return { name, value: token.$value };
  });
  const byName = new Map(palette.map((p) => [p.name, p]));

  const semantic = entries(tokens.shadcn, 'shadcn').map(([name, token]) => {
    const match = ALIAS.exec(token.$value);
    const target = match && match[1] === 'color' ? byName.get(match[2]) : undefined;
    if (!target) throw new Error(`shadcn.${name}: "${token.$value}" must be an alias of a colour token, like "{color.background}"`);
    const opaque = HEX.test(target.value);
    return { name, ref: target.name, opaque, value: opaque ? channels(target.value) : `var(--color-${target.name})` };
  });

  const dimension = (group) => entries(tokens[group], group).map(([name, token]) => {
    if (typeof token.$value !== 'string') throw new Error(`${group}.${name}: a dimension $value is a string like "0.5rem"`);
    return { name, value: token.$value };
  });

  return {
    palette,
    semantic,
    fonts: entries(tokens.font, 'font').map(([name, token]) => ({ name, value: fontStack(token.$value, `font.${name}`) })),
    spacing: dimension('spacing').map((s) => ({ ...s, key: s.name.replace('-', '.') })),
    radius: dimension('radius'),
  };
}

export function renderCss(tokens) {
  const model = resolveTokens(tokens);
  return [
    '/*',
    ...HEADER.map((line) => ` * ${line}`),
    ' *',
    ' * --color-*   the palette, as written in tokens.json',
    ' * the rest    the names components use; an opaque colour is written as RGB channels of the',
    ' *             palette colour named in the comment, for `rgb(var(--primary) / <alpha-value>)`',
    ' */',
    ':root {',
    '  color-scheme: light;',
    ...model.palette.map((p) => `  --color-${p.name}: ${p.value};`),
    ...model.semantic.map((s) => `  --${s.name}: ${s.value};${s.opaque ? ` /* ${s.ref} */` : ''}`),
    ...model.fonts.map((f) => `  --font-${f.name}: ${f.value};`),
    ...model.spacing.map((s) => `  --space-${s.name}: ${s.value};`),
    ...model.radius.map((r) => `  --radius-${r.name}: ${r.value};`),
    '}',
    '',
  ].join('\n');
}

export function renderTailwind(tokens) {
  const model = resolveTokens(tokens);
  const names = new Set(model.semantic.map((s) => s.name));
  const byName = new Map(model.semantic.map((s) => [s.name, s]));
  const colour = (name) => (byName.get(name).opaque ? `'rgb(var(--${name}) / <alpha-value>)'` : `'var(--${name})'`);
  const key = (name) => (/^[a-z][a-zA-Z0-9]*$/.test(name) ? name : `'${name}'`);

  // `card` + `card-foreground` → card: { DEFAULT, foreground }, the shape shadcn components expect.
  const colours = [];
  for (const { name } of model.semantic) {
    if (name.endsWith('-foreground') && names.has(name.slice(0, -'-foreground'.length))) continue;
    colours.push(names.has(`${name}-foreground`)
      ? `  ${key(name)}: { DEFAULT: ${colour(name)}, foreground: ${colour(`${name}-foreground`)} },`
      : `  ${key(name)}: ${colour(name)},`);
  }

  const block = (comment, constant, lines) => ['', `/** ${comment} */`, `export const ${constant} = {`, ...lines, '} as const;'];

  return [
    ...HEADER.map((line) => `// ${line}`),
    ...block('Tailwind `theme.extend.colors`: `bg-background`, `text-muted-foreground`, `bg-primary/90`, ...', 'tokenColors', colours),
    ...block('Tailwind `theme.extend.fontFamily`: `font-sans`, `font-mono`.', 'tokenFonts', model.fonts.map((f) => `  ${key(f.name)}: 'var(--font-${f.name})',`)),
    ...block('Tailwind `theme.extend.spacing`: `p-4`, `gap-2`, `h-10`, ... (keys not listed here keep the Tailwind default).', 'tokenSpacing', model.spacing.map((s) => `  '${s.key}': 'var(--space-${s.name})',`)),
    ...block('Tailwind `theme.extend.borderRadius`: `rounded-sm`, `rounded-md`, `rounded-lg`, ...', 'tokenRadius', model.radius.map((r) => `  ${key(r.name)}: 'var(--radius-${r.name})',`)),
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
