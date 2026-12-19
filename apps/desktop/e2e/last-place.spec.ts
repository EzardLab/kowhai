import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false), { timeout: 30_000 }).toBe(true);
  return { app, window };
}

function windowBounds(app: ElectronApplication) {
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds());
}

test("starts again on the screen, paper, page, folder and window size it was closed with", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-last-place-"));
  const apps: ElectronApplication[] = [];
  const start = async () => {
    const opened = await launch(userDataDir);
    apps.push(opened.app);
    return opened;
  };
  try {
    const first = await start();
    await expect(first.window.getByTestId("library-screen")).toBeVisible();
    await first.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setBounds({ x: 60, y: 60, width: 1120, height: 700 });
    });
    await expect.poll(async () => (await windowBounds(first.app))?.width).toBe(1120);
    await first.window.getByTestId("nav-reader").click();
    await first.window.getByTestId("open-pdf").setInputFiles(paperFile());
    const reader = first.window.frameLocator('[data-testid="reader-frame"]');
    await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
    await reader.getByTitle("Next Page").click();
    await reader.getByTitle("Next Page").click();
    await expect(first.window.getByTestId("reader-page")).toHaveAttribute("data-page", "3");
    const left = await windowBounds(first.app);
    await first.app.close();

    const second = await start();
    await expect(second.window.getByTestId("app-root")).toHaveAttribute("data-screen", "reader");
    await expect(second.window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await expect(second.window.getByTestId("reader-page")).toHaveAttribute("data-page", "3", { timeout: 30_000 });
    const back = await windowBounds(second.app);
    expect(back?.width).toBe(left?.width);
    expect(back?.height).toBe(left?.height);
    await second.window.screenshot({ path: test.info().outputPath("last-place-reader.png") });

    await second.window.getByTestId("nav-library").click();
    await second.window.getByTestId("nav-unfiled").click();
    await second.window.getByTestId("folder-collapse").click();
    await expect(second.window.getByTestId("folder-column")).toHaveCount(0);
    await second.app.close();

    const third = await start();
    await expect(third.window.getByTestId("library-screen")).toBeVisible();
    await expect(third.window.getByTestId("app-crumb")).toHaveText("書庫 / 未分類");
    await expect(third.window.getByTestId("folder-column")).toHaveCount(0);
    await expect(third.window.getByTestId("reader-frame")).toHaveCount(0);
    await third.window.screenshot({ path: test.info().outputPath("last-place-library.png") });
    await third.window.getByTestId("nav-reader").click();
    await expect(third.window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await expect(third.window.getByTestId("reader-page")).toHaveAttribute("data-page", "3", { timeout: 30_000 });
    await expect(third.window.getByTestId("reader-error")).toHaveCount(0);
    await third.app.close();

    const hurried = await start();
    await expect(hurried.window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await hurried.window.getByTestId("nav-sync").click();
    await expect(hurried.window.getByTestId("sync-screen")).toBeVisible();
    await hurried.window.getByTestId("nav-reader").click();
    await expect(hurried.window.getByTestId("reader-page")).toHaveAttribute("data-page", "3", { timeout: 30_000 });
    await expect(hurried.window.getByTestId("reader-error")).toHaveCount(0);
    await hurried.app.close();

    const papers = join(userDataDir, "papers");
    for (const name of await readdir(papers)) {
      await rm(join(papers, name));
    }
    const fourth = await start();
    await expect(fourth.window.getByTestId("reader-notice")).toContainText("還沒同步到這台電腦");
    await expect(fourth.window.getByTestId("reader-empty")).toBeVisible();
    await fourth.app.close();
  } finally {
    await Promise.all(apps.map((app) => app.close().catch(() => undefined)));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
