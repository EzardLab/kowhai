# Review an agent's folder suggestions

When Claude Code proposes folders for papers through `library-cli classify propose` (or the `classify:propose` socket call), the suggestions wait in 任務 under 資料夾變更 until a member accepts or rejects them. The agent cannot accept its own suggestions.

## Sub-features

- 資料夾變更 (`review-tab-folders`) is first under 等你確認 in the left column of 任務, with its pending count. The screen opens on it when a folder change waits.
- Suggestions are grouped by target folder: existing folders first (shown by their full path), then folders that do not exist yet, marked 新資料夾，同意時會建立. Each row shows the paper title and the agent's reason.
- 同意 files the paper (creating the folder first when it is new). 退回 opens ready-made reasons and a box for another one (both optional) and removes the suggestion. A group with more than one paper has 全部同意（N）, which accepts them one after another.
- A row can also read 建立空資料夾 (no paper) or 從「folder」移到這裡 (`classify-from`, a move). Those come from `kowhai-library` in the AI 對話 panel; `pnpm verify --feature agent-panel` drives the first.
- Deletions come last, under 刪除資料夾 and 刪除論文. Each row says what goes with it (`classify-deletion`) and has 同意刪除. There is no 全部同意 for them. `pnpm verify --feature agent-panel` drives a folder deletion.
- The list updates by itself when an agent proposes more while the screen is open.

## How to get to it (user POV)

Click 任務 in the icon rail, then 資料夾變更.

## Driving it with Playwright Electron

`pnpm verify --feature folder-suggestions` launches the app with the two sample papers, makes a Reactors folder, opens 資料夾變更 (empty state), proposes one paper for Reactors and one for a new Thermal hydraulics folder through the socket, checks the two groups and the new-folder tag, rejects the first with a reason, accepts the second (the folder is created with the paper), then proposes both papers for Reactors and presses 全部同意（2）, and checks both are filed and the empty state is back.
