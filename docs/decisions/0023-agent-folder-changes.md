# 0023 An agent can ask for folder changes, and a member approves them

Date: 2026-12-18. Third step of [0021](0021-agent-panel.md), for folders. Ezard found that Claude in the AI 對話 panel could not make a folder or copy or move papers between folders, and chose that such changes wait in 待確認 instead of happening at once.

## Decision

An agent can ask for three changes, each with a reason: make a folder, copy papers into a folder, and move papers from one folder to another. Nothing changes until a member presses 同意.

They are stored as the folder suggestions that already exist, with two more fields:

- `fromCollectionId`, when set, makes the suggestion a move. Verifying it adds the paper to the new folder and takes it out of this one in one transaction.
- `paperId` may be missing. Such a suggestion only makes an empty folder.

In the panel the agent uses `kowhai-library new-folder`, `copy`, `move` and `waiting` (`tools/library-cli/src/change-args.ts`, `change-folders.ts`). They reach the open app through its local socket with the call `folders:propose` (`apps/desktop/src/main/folder-change-calls.ts`). The guide `KOWHAI.md` tells the agent about them, and that these folders are not on the disk.

## Why each choice

- **The same review, not a second one.** The rule that only a member files papers, its types and its screen already exist.
- **One paper can wait for several folders when the caller asks for it** (`severalPerPaper`). Copying a paper into two folders is a normal request in a conversation. The classify job keeps one suggestion per paper.
- **A paper cannot wait for two moves out of the same folder.** Accepting both would leave it in two folders.
- **A move whose old folder has gone, or no longer holds the paper, still files the paper.** The end state is the one that was asked for.

## Limits

- An older Kowhai that syncs the same library does not show a suggestion without a paper, and accepts a move as a copy.
- A folder inside a folder that is itself waiting has to be asked for after the first one is accepted.
- Deleting came later, in [0028](0028-agent-deletions.md).
- Renaming and moving whole folders, and taking a paper out of a folder without a new one, stay with the person.
