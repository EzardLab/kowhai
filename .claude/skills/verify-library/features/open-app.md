# Open the app

The main window appears on launch with the title "Kowhai" and a line naming the platform it runs on.

## Sub-features

- Window shows after the renderer is ready (`ready-to-show`), not before.
- `app-root` heading reads "Kowhai".
- `platform` text equals Node's `process.platform` (`darwin`, `win32`, `linux`).

## How to get to it (user POV)

Start Kowhai. The window opens by itself. Nothing to click.

## Driving it with Playwright Electron

`pnpm verify --feature open-app`. The driver waits until a `BrowserWindow` is visible, waits for `getByTestId("app-root")`, reads the window title and `getByTestId("platform")`, and saves `open-app.png`.

End state that proves it: report shows four passing checks and the screenshot shows the heading and the platform line.

## Gotchas

- Linux needs a display: `xvfb-run -a pnpm verify`. On Ubuntu 23.10 and later, CI also needs `sysctl kernel.apparmor_restrict_unprivileged_userns=0` for the Electron sandbox.
- A screenshot taken before the window is shown comes out blank, which is why the driver waits for visibility first.
