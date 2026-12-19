# Review an agent's folder suggestions

When Claude Code proposes folders for papers through `library-cli classify propose` (or the `classify:propose` socket call), the suggestions wait in 待確認 under 資料夾變更 until a member accepts or rejects them. The agent cannot accept its own suggestions.

## Sub-features

- The column on the left of 待確認 lists every paper with claims and, under 整理書庫, 資料夾變更 (`review-tab-folders`), each with its pending count. It opens on 資料夾變更 when no claim waits and a folder change does.
- Suggestions are grouped by target folder: existing folders first (shown by their full path), then folders that do not exist yet, marked 新資料夾，同意時會建立. Each row shows the paper title and the agent's reason.
- 同意 files the paper (creating the folder first when it is new). 退回 opens ready-made reasons and a box for another one (both optional) and removes the suggestion. A group with more than one paper has 全部同意（N）, which accepts them one after another.
- A row can also read 建立空資料夾 (no paper) or 從「folder」移到這裡 (`classify-from`, a move). Those come from `kowhai-library` in the AI 對話 panel; `pnpm verify --feature agent-panel` drives the first.
- The list updates by itself when an agent proposes more while the screen is open.

## How to get to it (user POV)

Click 待確認 in the icon rail, then 資料夾變更.

## Driving it with Playwright Electron

`pnpm verify --feature folder-suggestions` launches the app with the two sample papers, makes a Reactors folder, opens 資料夾變更 (empty state), proposes one paper for Reactors and one for a new Thermal hydraulics folder through the socket, checks the two groups and the new-folder tag, rejects the first with a reason, accepts the second (the folder is created with the paper), then proposes both papers for Reactors and presses 全部同意（2）, and checks both are filed and the empty state is back.
