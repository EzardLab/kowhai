import { expect, type ElectronApplication, type Page } from "@playwright/test";

export async function wideWindow(app: ElectronApplication, window: Page): Promise<void> {
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false), { timeout: 30_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900));
  await expect.poll(() => window.evaluate<number>("innerWidth")).toBe(1440);
}
