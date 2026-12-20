# 0028 An agent can ask to delete papers and folders, and a member approves each one

Date: 2026-12-19. Extends [0023](0023-agent-folder-changes.md), which left deleting to the person. Ezard asked that the agent can start a deletion of a folder or a paper.

## Decision

An agent can ask to delete a paper from the library or a folder, each with a reason. Nothing is deleted until a member approves it, and an agent cannot approve.

Core stores these as removal suggestions, in a part of the library of their own (`removalSuggestions`). `proposeRemovals` adds them, `verifyRemovalSuggestion` approves and deletes in one transaction, `rejectRemovalSuggestion` keeps the item.

In the panel the agent uses `kowhai-library delete-paper` and `delete-folder`. They go through `folders:propose`, the call that folder changes already use. The guide `KOWHAI.md` tells the agent to ask only for what the person named, and to check first when it is unclear.

They wait in 任務, 資料夾變更, under 刪除資料夾 and 刪除論文. Each row says what goes with it.

## What an approval deletes

- **A paper:** the paper with its highlights, comments, note and claims, and its place in every folder. The same as `removePaper`.
- **A folder:** the folder and the folders inside it. Its papers stay in the library. The same as deleting it in the 資料夾 column.

In the same transaction it rejects, in the name of the member who approved, every pending suggestion that can no longer happen: folder changes for the deleted paper, folder changes into, out of or under a deleted folder, and deletions of the folders inside a deleted folder. Their reason says the paper or folder was deleted.

## Why each choice

- **Apart from folder suggestions.** Every folder suggestion ends in a folder, and its types say so. An older Kowhai ignores the new part, so it can never take a deletion for something else.
- **An approval whose paper or folder has already gone succeeds.** The end state is the one that was asked for, and the suggestion does not stay stuck.

- **What waits on a deleted item is rejected, not left.** Otherwise it stays in 資料夾變更, and 同意 fails on it every time.
- **A batch from the agent is all or nothing.** `checkRemovals` reads every deletion before `folders:propose` saves anything, so a deletion that cannot be read does not leave the batch's folder changes behind.
- **No 全部同意 for deletions.** One click should not delete many papers with their notes.

## Limits

- A paper open in a reader tab stays open after it is deleted, until the tab is closed. New highlights on it are not saved.
- The PDF file itself stays in Kowhai's data folder and on Google Drive. Nothing in Kowhai deletes PDF files yet.
- An older Kowhai that syncs the same library does not show these suggestions.
