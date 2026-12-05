# Design: Simply Sorted

The locked system. Pages share it. Change it on purpose.

## System
- Genre: playful
- Shape of the first page: a drop tray with coloured folders, then a mosaic of the twelve families
- Theme: the brand (sage off-white and ink black) with a full palette
- Axes: light and dark paper, grotesk display, green accent · posture: full-palette

## Tokens
`src/assets/css/tokens.css` is the source of truth.
- Paper, ink and accent roles come in a light and a dark set.
- Each family of tools owns one bright fill (`--hue-*`) that always carries `--color-on-hue`, and one readable ink (`--deep-*`). A hue is never used for another family's things.
- Faces: Bricolage Grotesque for heads, Figtree for everything else, JetBrains Mono only for code and keys.
- Radius: 12px fields, 22px cards, 32px head blocks, pills for controls.

## Controls
- Primary: ink fill, pill; inside a tool it takes the family's fill.
- Secondary: raised paper with a hairline, same height.

## Motion
- Home: headline words and folders sort into place once; two rows of tool names move and can be paused; family blocks settle as they scroll in.
- Elsewhere: a short entrance, hover lifts, a pop when a result is ready.
- Only `transform` and `opacity`. Under reduced motion nothing moves. No page may hide content without script.
