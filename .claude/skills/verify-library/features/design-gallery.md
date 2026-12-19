# Design gallery

A page inside the app that shows the design tokens and every base component, so a change to `tokens.ts` or `ui/` can be seen in both themes. It is for building the app, not for readers of papers.

## Sub-features

- `theme-system`, `theme-light`, `theme-dark` set or remove `data-theme` on `<html>`. System follows the operating system through `prefers-color-scheme`.
- `gallery-colors` shows each colour token as a swatch with its name, `gallery-type` each text style with Traditional Chinese and English sample text.
- `gallery-buttons`, `gallery-fields`, `gallery-tags` show `Button`, `TextField` (with hint and error) and `Tag`, `ReaderMark`, `ReviewBadge`.
- `gallery-papers` shows `PaperRow`. Clicking a row selects it (`aria-pressed="true"`) and clears the others.
- `gallery-annotations` shows `AnnotationItem` in each annotation colour, from a person and from the agent, with a pending one.
- `gallery-captures` shows agent output that waits for a person: a list row with the paper, the reason marked AI, and its buttons.

## How to get to it (user POV)

Start Kowhai and open the address with `#design` at the end. There is no menu item for it.

## Driving it with Playwright Electron

`pnpm verify --feature design-gallery`. The driver sets `location.hash` to `#design` and reloads, waits for `design-gallery`, clicks the second paper row, then for Light and Dark clicks the theme button, reads the body background and screenshots the whole window and each section. It clicks System, then clears the hash and reloads so later features start from the normal window.

End state that proves it: six passing checks, the light body background is `rgb(251, 248, 241)` and the dark one `rgb(19, 26, 22)`, and one screenshot per section per theme.

## Gotchas

- Run it after the other features or on its own: it reloads the window twice.
- Section screenshots are element screenshots, so a section taller than the window is still captured whole.
