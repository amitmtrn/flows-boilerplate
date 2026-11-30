# Use your own brand: change the design tokens

The starter ships a plain, neutral look: greys, one accent, a destructive colour, system fonts,
one light theme. It is a placeholder. Your brand goes in ONE file,
`client/src/tokens/tokens.json`; the CSS variables and the Tailwind config are generated from it,
and no component has to change.

Rules: [`client/ARCHITECTURE.md`](../../client/ARCHITECTURE.md) section 12.

## The file

`tokens.json` is in the W3C Design Tokens format (`$value`, `$type`, groups):

| Group | What to put in | Becomes |
|---|---|---|
| `color` | your palette: `background`, `surface`, `muted`, `border`, `input`, `foreground`, `muted-foreground`, `accent`, `accent-foreground`, `destructive`, `destructive-foreground`, `ring`, `overlay` | `--color-<name>` |
| `shadcn` | which palette colour each component name means (aliases: `"{color.accent}"`) | `--<name>`, Tailwind `bg-primary`, `text-muted-foreground`, … |
| `font` | `sans` and `mono` stacks | `--font-<name>`, Tailwind `font-sans`, `font-mono` |
| `spacing` | the spacing scale | `--space-<name>`, Tailwind `p-4`, `gap-2`, … |
| `radius` | the corner radius scale | `--radius-<name>`, Tailwind `rounded-md`, … |

## Drop in your brand

1. Put your values in the `color` group. Keep the token names: the components and the contrast
   test refer to them. A 6-digit hex for an opaque colour, `rgba(r, g, b, a)` for a translucent one.

```json
"accent": { "$value": "#7C3AED", "$description": "The accent: primary buttons, links, selection" },
"ring":   { "$value": "#7C3AED", "$description": "Focus ring" }
```

2. Fonts: put your family first and keep a generic family last. Loading the font file is yours to
   add (a `@font-face` rule or a font package imported in `client/src/main.tsx`).

```json
"sans": { "$value": ["Inter", "system-ui", "sans-serif"] }
```

3. Radius and spacing: change the values, keep the names (`sm`, `md`, `lg`, …; `1`, `2`, `4`, …).

4. Regenerate and commit the two generated files:

```bash
npm run tokens       # writes client/src/tokens/tokens.gen.css and client/src/tokens/tailwind.gen.ts
```

5. Run the tests. `client/tests/tokens/contrast.test.ts` checks your colours:

```bash
npm --prefix client test
```

| Kind | Must reach |
|---|---|
| text on its surface (`foreground`, `muted-foreground`, each `-foreground` on its fill, the accent and the destructive colour used as text) | 4.5:1 |
| graphics and accents (fills, the focus ring, form-field borders) | 3:1 |
| button text on the hover fill (`bg-primary/90`) | 4.5:1 |

A failing ratio means the colour is not readable: change the colour, not the threshold.

6. Look at it: `npm --prefix client run storybook`. Every atom, molecule and organism is there.

## Change what a component colour means

The names every component uses (`background`, `card`, `primary`, `secondary`, `muted`, `accent`,
`destructive`, `border`, `input`, `ring`) are **aliases** in the `shadcn` group:

```json
"primary": { "$value": "{color.accent}", "$description": "Primary button fill" }
```

Point an alias at another palette colour, run `npm run tokens`, and every component follows. Note
the two "accents": your brand accent is the alias `primary`; shadcn's `accent` is the hover
surface, by default the `muted` grey.

## Add a colour

1. Add it to the `color` group with a `$description`.
2. Add an alias in the `shadcn` group under the name components will use (`"success": { "$value":
   "{color.success}" }`, and `success-foreground` if text sits on it). It becomes the Tailwind
   colour of that name (`bg-success`, `text-success-foreground`), with opacity modifiers when the
   colour is opaque.
3. Add the pair to `TEXT_PAIRS` or `GRAPHIC_PAIRS` in `client/tests/tokens/contrast.test.ts`, so its
   contrast is tested.

## A second theme

The starter has one light theme and no theme switch, on purpose. If you need a dark theme, it is a
feature to build: a second set of values in `tokens.json`, a second block in the generator
(`client/scripts/tokens.mjs`), the contrast test run on both, and a switch.

## Do not

- Edit `tokens.gen.css` or `tailwind.gen.ts` by hand (`npm run tokens:check` and a test fail).
- Write a colour in `client/src/index.css`, in `tailwind.config.ts` or in a component. A hex,
  `rgb()` or `hsl()` literal or an inline `style` in a component fails lint and `npm test` (UI-007).

## Check

```bash
npm run tokens:check && npm --prefix client run lint && npm --prefix client test && npm --prefix client run build
```
