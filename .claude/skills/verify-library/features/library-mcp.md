# Claude Code uses the library through MCP

`library-cli mcp` is an MCP server on stdio. Claude Code adds it once (`claude mcp add kowhai -- npx tsx <repo>/tools/library-cli/src/index.ts mcp`) and then reads the open library and proposes folders as tools. It talks only to the running app through `agent-socket.json`, like the other library-cli commands.

## Sub-features

- Tools: `list_papers` (`folderId` or `unfiled`), `search_papers` (`query`), `list_folders`, `pending_folder_suggestions`, `propose_folder_suggestions` (`suggestions`, `allowNewFolders`), `propose_deletions` (`deletions`: each `paperId` or `folderId`, and `reason`). Each returns the JSON the matching `--json` command prints.
- No tool accepts or rejects. Proposals and deletion requests wait in 任務 > 資料夾變更; nothing is deleted until a member accepts.
- `propose_deletions` returns `{proposed, skipped}`; a deletion with both or neither of `paperId` and `folderId`, or without a reason, gets JSON-RPC error -32602 and nothing is sent.
- With Kowhai closed, a tool call returns a tool error that says so. Bad arguments or an unknown tool get JSON-RPC error -32602.
- `--data-dir <folder>` or `KOWHAI_DATA_DIR` points it at another library, as for the other commands.

## How to get to it (user POV)

Nothing new on screen. In Claude Code, after `claude mcp add`, ask it to sort papers into folders; its proposals show up in 資料夾變更.

## Driving it with Playwright Electron

`pnpm verify --feature library-mcp` launches the app with the two sample papers, makes a Reactors folder, starts `library-cli mcp --data-dir <profile>`, initializes, lists tools, lists unfiled papers and folders, searches for "coolant", proposes that paper for Reactors (it must show in the 資料夾變更 tab), asks to delete the Reactors folder with `propose_deletions` (it must show as a deletion in 資料夾變更 while `list_folders` still lists Reactors), asks to delete a paper and a folder in one item (error -32602), proposes a new folder without `allowNewFolders` (it must be skipped), calls a made-up accept tool (error -32602), then closes the app and checks that the next call is a tool error saying Kowhai is not open.
