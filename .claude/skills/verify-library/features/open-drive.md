# Open the Google Drive folder

"打開 Google Drive" on the sync screen opens Kowhai's folder in the browser, so the person can look at the PDFs (`papers`) and their folders (`collections`).

## Sub-features

- `google-open-drive` shows only when signed in to Google, beside `google-sign-out`.
- Main looks up the `Kowhai` folder it syncs to and opens its page with `authuser=<signed-in email>`, so a browser with several Google accounts uses the right one.
- If the person deleted the folder, a new one is made and opened. The next sync fills it.
- If Drive cannot be reached, nothing opens and `google-message` says why.

## How to get to it (user POV)

Sign in with Google, open 同步, click "打開 Google Drive".

## Driving it with Playwright Electron

`pnpm verify --feature open-drive`. Real sign-in needs a Google account, so the driver replaces main's `google:status` and `google:open-drive` handlers, reloads the window, opens 同步, checks the button's label and clicks it twice. The second answer carries a message, which must show. Screenshot `open-drive`.

## Gotchas

- The driver proves the button, not the page that opens. Finding the folder and building the address are covered by `google-drive-store.test.ts` and `google-account.test.ts` against the fake Drive.
- With `KOWHAI_SYNC_FOLDER` set the whole Google row is hidden, so the button is too.
