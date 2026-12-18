# Agents reach the open library

While Kowhai runs, a program on the same computer, such as `library-cli`, can call the library through a local socket instead of opening the library file itself. Only one Kowhai runs per user data folder, and the app holds `library.lock` while it runs.

## Sub-features

- On start the app writes `agent-socket.json` in its user data folder with the socket path, a new random token and its pid. Only the user can read the file. It is removed when the app closes.
- Each request is one line of JSON: `{"id": "1", "token": "...", "call": "library:list-papers"}`. The answer is `{"id": "1", "ok": true, "value": ...}`, or `{"ok": false, "error": {"code", "message"}}` with code `unauthorized`, `bad-request`, `unknown-call`, `bad-input` or `failed`. A wrong token or a line that is not a request ends the connection.
- Calls: `library:list-papers`, `classify:pending` and `classify:propose`. A proposal names a paper, an existing `folderId` or a `newFolder` (only with `allowNewFolders: true`), and a reason; it is stored as a pending suggestion under a finished classify job. `classify:accept` and `classify:reject` exist only on the app's IPC (`window.kowhai.classify`), so the socket answers them with `unknown-call`.
- The app writes its pid to `library.lock` and removes it on quit. If another process holds the lock, the app waits up to 10 seconds and then stops with a message. A lock left by a process that has ended is cleared.
- Starting Kowhai a second time on the same user data folder brings the first window forward and the second app exits.

## How to get to it (user POV)

Nothing on screen. Open Kowhai, then look in its user data folder for `agent-socket.json` and `library.lock`.

## Driving it with Playwright Electron

`pnpm verify --feature agent-socket` launches the app with the two sample papers, reads `agent-socket.json`, lists the papers through the socket, tries a wrong token and an unknown call, makes a folder, proposes a sample paper for it through `classify:propose`, reads it back from `classify:pending` and from `library-cli classify pending --json` and `library-cli folders list` (with `--data-dir` set to the verify profile), checks that `classify:accept` is refused on the socket, accepts it through `window.kowhai.classify.accept` and checks the paper is in the folder, starts a second app on the same profile (it must exit with code 0 while the first keeps answering), then closes the app and checks that both files are gone.
