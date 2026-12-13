# Open the app

The main window appears on launch with the title "Kowhai", the kowhai icon, a line naming the platform it runs on and the app version.

## Sub-features

- Window shows after the renderer is ready (`ready-to-show`), not before.
- `app-root` heading reads "Kowhai".
- `platform` text equals Node's `process.platform` (`darwin`, `win32`, `linux`).
- `app-version` text equals Electron's `app.getVersion()`, passed from main to the preload as `--kowhai-version`.
- The window and, when not packaged, the macOS Dock use `apps/desktop/build/icon.png` (see `docs/brand/README.md`).

## How to get to it (user POV)

Start Kowhai. The window opens by itself. Nothing to click.

## Driving it with Playwright Electron

`pnpm verify --feature open-app`. The driver waits until a `BrowserWindow` is visible, waits for `getByTestId("app-root")`, reads the window title, `getByTestId("platform")` and `getByTestId("app-version")`, saves `open-app.png`, loads the app icon with Electron's `nativeImage` and saves it as `app-icon.png`.

End state that proves it: report shows six passing checks, the screenshot shows the heading, the platform line and the version line, and `app-icon.png` shows the kowhai icon.

## Gotchas

- Linux needs a display: `xvfb-run -a pnpm verify`. On Ubuntu 23.10 and later, CI also needs `sysctl kernel.apparmor_restrict_unprivileged_userns=0` for the Electron sandbox.
- A screenshot taken before the window is shown comes out blank, which is why the driver waits for visibility first.
- Page screenshots never include the title bar, taskbar or Dock, so the icon is checked by loading it in Electron, not by a screenshot of the window frame.
