# Ask Claude about selected words (問 Claude)

In the reader, the person picks words and asks Claude about them. Kowhai opens AI 對話 and types a question for them; they finish it and press Enter. The panel itself is in `agent-panel.md` and decision `docs/decisions/0021-agent-panel.md`.

## Sub-features

- Right-clicking selected words in the PDF puts "問 Claude" first in zotero/reader's `.context-menu`, above 複製. With nothing selected the menu is unchanged.
- `annotation-ask` (問 Claude icon) on each highlight card in 標註與論點 asks about that highlight's words. It is disabled for marks without words (ink, image).
- Either one shows `agent-panel`, brings the open Claude tab forward, else the latest Claude tab, else opens a new "Claude" tab, and types one line: the paper's title, its library id (`data-paper` on `reader-pane`), 第 N 頁, the words in 「」 (cut at 600 characters), a pointer to `kowhai-library` and `KOWHAI.md`, ending in "我的問題：". It is pasted, so a Claude Code that asked for bracketed paste gets it as a paste; control characters from the PDF are dropped.
- Nothing is sent: the person types the question and presses Enter.
- A new tab is typed into once the agent has drawn its screen and gone quiet for 0.8 s (or after 15 s at most).
- Code: `packages/reader-bridge/src/selection.ts` (reads `_selectionRanges` of the page view that was right-clicked, in `boundaries/reader-view.ts`), `apps/desktop/src/renderer/agent-panel/ask-prompt.ts`, `agent-panel/tabs.ts` (`typeInClaude`), `hooks/use-agent-ask.ts`, `hooks/use-agent-terminal.ts`.

## How to get to it (user POV)

Open a paper, drag over a sentence, right-click it and choose 問 Claude. Or press the 問 Claude icon on a highlight in the annotations panel.

## Driving it with Playwright Electron

`pnpm verify --feature ask-claude`. The driver points `KOWHAI_CLAUDE_PATH` at the fake CLI (`apps/desktop/e2e/fixtures/fake-agent-cli.mjs`), opens `sample-paper.pdf`, selects "People and agents read", right-clicks and picks 問 Claude, checks the typed line names the paper id, page and `kowhai-library` and was not sent, types "why" and Enter, then highlights the same words and presses `annotation-ask`, which must type into the same Claude tab.

End state that proves it: six passing checks, and `ask-claude-menu.png`, `ask-claude-typed.png`, `ask-claude-highlight.png`.

## Gotchas

- The question wraps over several terminal rows, and a wide character at a row end leaves a blank cell, so compare the terminal text with all whitespace removed.
- The agent panel narrows the reader, so measure the line again after it opens.
- Focus moves to the terminal only when the question is typed; wait for it before typing with the keyboard.
