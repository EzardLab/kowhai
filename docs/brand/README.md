# Kowhai logo

The mark is two kōwhai flowers hanging from one stem. The gold flower is the person and the ivory flower is the AI: they read the same paper together.

## Files

| File | Use |
|---|---|
| `kowhai-icon.svg` | App icon and the mark at 48 px and up |
| `kowhai-icon-small.svg` | The mark at 16 and 32 px. The stem is thicker so it survives small sizes |
| `kowhai-glyph.svg` | The mark without its tile, for light backgrounds |
| `kowhai-glyph-mono.svg` | One-colour mark. It takes `currentColor`, so set `color` on the element that holds it |
| `kowhai-lockup.svg` | Mark and wordmark on light backgrounds |
| `kowhai-lockup-dark.svg` | Mark and wordmark on dark backgrounds |

`apps/desktop/build/` holds the app icons made from these SVGs, in the layout electron-builder expects:

| File | Use |
|---|---|
| `icon.png` | 1024 px icon for Linux and Windows |
| `icon.ico` | Windows, 16 to 256 px |
| `icon.icns` | macOS, drawn inside the macOS icon grid (824 px artwork on a 1024 px canvas) |
| `icon-macos.png` | The same macOS artwork as a PNG |
| `icons/NxN.png` | Linux, 16 to 512 px |

No build step reads them yet. They are ready for when packaging is added.

## Colours

| Name | Hex | Role |
|---|---|---|
| Kōwhai gold | `#F2B705` | The person's flower |
| Ivory | `#FAF6EC` | The AI's flower, wordmark on dark |
| Deep green | `#1F3B2D` | Icon tile, wordmark on light |
| Leaf green | `#8DB577` | Stem |

On light backgrounds without the tile, `kowhai-glyph.svg` uses a darker gold `#E9A800`, a darker stem `#6E9A58` and deep green for the AI flower, because ivory disappears on white.

## Wordmark

The wordmark is "kowhai" in Manrope Bold with -0.03 em tracking, converted to outlines so it renders without the font. Manrope is licensed under the SIL Open Font License 1.1.

## Rules

- Keep the tile's corner radius at 14/64 of its width.
- Use `kowhai-icon-small.svg` at 32 px and below.
- Do not recolour the two flowers to the same colour, except in the one-colour mark.
