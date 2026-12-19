# Design system

Colours, type, spacing and components for the Kowhai desktop app. The values live in code, in `apps/desktop/src/renderer/design/tokens.ts`. `installTokens()` writes them into the window as CSS custom properties before React starts, so every stylesheet uses `var(--name)` and never a raw colour.

## Ideas

- **Two flowers, two readers.** Kōwhai gold (`person`) marks what the person did. The agent's flower is ivory on dark and deep green on light (`agent`). Agent output that waits for a person always says so. Among other content (annotation cards, badges, counts) it sits on `agent-soft` with a dashed `agent-line` border until someone confirms it. On the screens where everything waits (待確認, 找論文) the items are a plain list (`k-list`): words quoted from a paper have a dashed `agent-line` underline, and the agent's reason has an AI tag (`AgentReason`).
- **Paper, not chrome.** Warm off-white `surface-page`, hairline `line` dividers and almost no shadow. Only menus and popovers use `shadow-popover`.
- **Brand green for actions.** The primary button is `brand` (deep green on light, leaf green on dark). Gold is never a button colour, so gold always means the person.
- **Readable Chinese.** Body text is 14 px on 22 px leading. The sans stack lists Traditional Chinese faces before any Simplified fallback, so Chinese text never picks Simplified glyphs. Paper titles and quotes use the serif stack.

## Tokens

| Group | Names |
|---|---|
| Surfaces | `surface-page`, `surface-raised`, `surface-sunken`, `surface-hover`, `surface-selected` |
| Lines | `line` (decorative), `line-strong` (control borders, 3:1) |
| Text | `ink`, `ink-muted` (4.5:1 on every surface), `ink-faint` (page and raised only) |
| Actions | `brand`, `brand-hover`, `on-brand`, `focus-ring` |
| Person and agent | `person`, `person-ink`, `person-soft`, `agent`, `agent-ink`, `agent-soft`, `agent-line` |
| States | `success-ink`, `success-soft`, `danger-ink`, `danger-soft` |
| Highlights | `anno-gold` (default), `anno-red`, `anno-green`, `anno-blue`, `anno-purple`, `anno-gray` |
| Spacing | `space-1` 4 px to `space-7` 48 px |
| Radius | `radius-sm` 4, `radius-md` 6, `radius-lg` 10, `radius-pill` |
| Sizes | `control-sm` 28, `control-md` 32, `sidebar-width` 248, `panel-width` 320, `reader-panel-width` 288 |
| Type classes | `text-display`, `text-title`, `text-heading`, `text-body`, `text-body-strong`, `text-small`, `text-label`, `text-paper-title`, `text-quote`, `text-mono` |
| Fonts | `--font-sans`, `--font-serif`, `--font-mono` |

## Scrollbars

`design/scrollbar.ts` draws every scrollbar on Windows and Linux: a transparent 12 px track with a 6 px rounded thumb in `line-strong`, `ink-muted` on hover and `brand` while dragged. macOS keeps its own scrollbars, which hide by themselves, and Windows high contrast keeps the system ones. The same CSS goes into zotero/reader's frames, and the agent terminal gets the same colours through its xterm theme. Gold is not used: it means the person.

## Themes

The window follows the system setting. Setting `data-theme="light"` or `data-theme="dark"` on `<html>` overrides it.

## Rules

`tokens.test.ts` fails the build when:

- a colour has no light or dark value,
- a text colour drops under 4.5:1 on a surface it is meant for,
- a control border, focus ring or the agent's dashed border drops under 3:1.

The gold `person` dot is under 3:1 on light surfaces, so it always sits next to a label or a name.

## Adding a screen

The app frame (top bar, side bar, routes) lives in `apps/desktop/src/renderer/App.tsx` and `renderer/shell/`. A new screen does not edit those files. It adds one file in its own folder, `apps/desktop/src/renderer/<folder>/view.tsx`, exporting `view`:

```tsx
import type { AppView } from "../shell/view-registry";
import { ImportScreen } from "./ImportScreen";

export const view: AppView = {
  id: "import", // route #/import, side bar test id nav-import, screen test id view-import
  label: "匯入", // side bar text and top bar crumb
  section: "library", // "library" (under 書庫), "work" (under 工作) or "end" (bottom, above 同步)
  order: 20, // position inside the section, smaller first
  render: ({ navigate }) => <ImportScreen onDone={() => navigate("library")} />,
};
```

The frame picks up every `view.tsx` at build time (`renderer/shell/views.ts`), adds the side bar item and the route, and refuses a duplicate or malformed id when the app starts. The view renders inside the main area, to the right of the side bar; use `screen-head`, `panel` and the components in `renderer/ui`. Built-in ids are `library`, `reader`, `sync` and `design`.
