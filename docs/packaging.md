# Packaging

`pnpm package` builds the app and makes an unsigned installer for the computer it runs on. The `Package` workflow (`.github/workflows/package.yml`) runs it on macOS, Windows and Linux when a `v*` tag is pushed and by hand from the Actions tab (decision 0018). To check a packaging change before it merges, run the workflow by hand on its branch.

| System | File | Made from |
|---|---|---|
| macOS (Apple silicon and Intel) | `kowhai-<version>-mac-universal.dmg` | `mac-universal/Kowhai.app` |
| Windows | `kowhai-<version>-win-x64.exe` (NSIS) | `win-unpacked/Kowhai.exe` |
| Linux | `kowhai-<version>-linux-x86_64.AppImage` | `linux-unpacked/kowhai` |

## How it is put together

1. `electron-vite build` bundles main, preload and renderer into `apps/desktop/out`. Main bundles every dependency (`externalizeDeps: false`), so the packaged app needs no `node_modules`. The one exception is `node-pty`, the native terminal module (decision 0021).
2. `apps/desktop/scripts/stage-app.mjs` copies `out/`, `build/icon.png` and a small `package.json` with no dependencies into `apps/desktop/dist/stage`, and `node-pty` for this system into `apps/desktop/dist/node-pty`, which ends up in the app's `resources/node-pty`.
3. `electron-builder` (config `apps/desktop/electron-builder.yml`) packs the staged folder into `app.asar` and makes the installers in `apps/desktop/dist/installers`. Icons come from `apps/desktop/build`.
4. `apps/desktop/scripts/smoke-packaged.mjs` launches the unpacked app with Playwright and checks the window opens, the app reports itself packaged, the icon is inside the package, the version shows and an agent terminal runs a stand-in CLI that can run `kowhai-library`. It uses a temporary profile, never the person's own library. When the Google OAuth secrets are readable it also checks that the build offers Google sign-in. It saves a screenshot in `apps/desktop/dist/smoke`.

## Google sign-in values

The build reads `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` from the environment, the same way `pnpm build` does. In CI they come from the Actions secrets and never touch the repository or the logs. A build without them works but offers no Google sign-in. A Google desktop OAuth client value ships inside every copy of the app, so anyone who has an installer can read it; Google treats desktop client secrets as not confidential.

## Building on your own computer

Run `pnpm install`, then `pnpm package`. On Linux `pnpm install` builds `node-pty`, which needs python3, make and g++. It makes the installer for the system you are on, in `apps/desktop/dist/installers`. To include Google sign-in, set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in the shell first; never write them into a file in the repository. `pnpm --filter @kowhai/desktop run smoke:packaged` then launches the packaged app and checks it (on Linux, run it under `xvfb-run -a` when there is no screen).

## Downloading a build

Open the repository's Actions tab, pick a successful `Package` run, and download `kowhai-installer-macOS`, `kowhai-installer-Windows` or `kowhai-installer-Linux` from the Artifacts list. You must be signed in to GitHub. Artifacts are kept for 14 days.

## Making a release

1. Open a pull request that sets `version` in `apps/desktop/package.json` and nothing else, and add it to the merge queue. Merging it starts the release, so merge it only when `main` is ready to ship.
2. Because the version changes, the merge queue runs the whole check on macOS, Windows and Linux (decision 0020), not on Linux only. It merges only if all three pass.
3. Once it is in `main`, the `Release tag` workflow tags that merge commit `v` plus the version and starts `Package` for the tag. It does nothing when the version did not change or the tag already exists, and it never moves a tag. If it fails, run `Release tag` by hand on `main`, or push the tag yourself as before: `git tag v0.1.0 <merge commit> && git push origin v0.1.0`.
4. The `Package` workflow runs the whole check on all three systems and builds and launch-tests all three installers. Only when all of that passes, its `draft release` job creates a **draft** pre-release for the tag with the installers, `SHA256SUMS.txt` and the text in `.github/release-notes.md`. The job stops if the tag does not match the app version.
5. Read the draft on the Releases page and publish it. Nothing is public until someone publishes the draft.

## Opening an unsigned build

Phase 1 has no code signing (decision 0007).

- macOS: the app is signed ad hoc only. After copying it to Applications, open it once with right click, Open, or allow it under System Settings, Privacy & Security, Open Anyway. If macOS says the app is damaged, run `xattr -cr /Applications/Kowhai.app`.
- Windows: SmartScreen says it protected your PC. Choose More info, then Run anyway.
- Linux: `chmod +x kowhai-*.AppImage` and run it. Some distributions need `libfuse2` for AppImages.
