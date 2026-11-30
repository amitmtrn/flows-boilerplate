# Change a design token

Colours are design tokens. The only file you edit is `client/src/tokens/tokens.json`; the CSS
variables and the Tailwind theme are generated from it.

Rules: [`client/ARCHITECTURE.md`](../../client/ARCHITECTURE.md) section 12.

## Change a colour

1. Edit the token. `$value` is the light value, `$extensions["com.codeinkit.modes"].dark` the dark one:

```json
"gold": {
  "$value": "#A8721C",
  "$description": "Brand, selection, graphics only (3:1)",
  "$extensions": { "com.codeinkit.modes": { "dark": "#E2B04A" } }
}
```

2. Regenerate and commit the two generated files:

```bash
npm run tokens       # writes client/src/tokens/tokens.gen.css and client/src/tokens/tailwind.gen.ts
```

3. Run the tests. `client/tests/tokens/contrast.test.ts` checks the new value in both themes:

```bash
npm --prefix client test
```

| Kind | Must reach |
|---|---|
| text (`text`, `dim`, `*-text`) on `bg`, `panel`, `panel-2` | 4.5:1 |
| graphics (`gold`, `added`, `changed`, `error`) | 3:1 |
| `on-error` on `error` | 4.5:1 |
| chip text on its `-tint`, the focus ring, every shadcn foreground/background pair | see the test |

A failing ratio means the colour is not readable: change the colour, not the threshold.

4. Look at it: `npm --prefix client run storybook`, toolbar → Theme → light / dark.

## Add a colour

1. Add it to the `color` group, with both values and a `$description`. Use a 6-digit hex for an
   opaque colour and `rgba(r, g, b, a)` for a translucent one.
2. `npm run tokens`. It becomes the CSS variable `--<name>` and the Tailwind colour `norn-<name>`
   (`text-norn-<name>`, `bg-norn-<name>`, `border-norn-<name>`).
3. If it is text or a graphic, add it to the `TEXT` or `GRAPHICS` list in
   `client/tests/tokens/contrast.test.ts` so its contrast is tested.

`norn-*` classes take no opacity modifier (`bg-norn-gold/50` does not exist): add a `-tint` token.

## Change what a component colour means

The shadcn names every component uses (`background`, `primary`, `muted`, `destructive`, `border`,
`ring`, …) are **aliases** in the `shadcn` group:

```json
"primary": { "$value": "{color.text}", "$description": "Primary button fill (ink)" }
```

Point the alias at another palette token, run `npm run tokens`, and every component follows. An
alias must point at an opaque colour: it is emitted as RGB channels so `bg-primary/90` works.

## Do not

- Edit `tokens.gen.css` or `tailwind.gen.ts` by hand (`npm run tokens:check` and a test fail).
- Write a colour in `client/src/index.css`, in `tailwind.config.ts` or in a component. A hex,
  `rgb()` or `hsl()` literal or an inline `style` in a component fails lint and `npm test` (UI-007).
- Use `text-destructive` for error text: it is the fill colour (3:1). Use `text-norn-error-text`.

## Check

```bash
npm run tokens:check && npm --prefix client run lint && npm --prefix client test && npm --prefix client run build
```
