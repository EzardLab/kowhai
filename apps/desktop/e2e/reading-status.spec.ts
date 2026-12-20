import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" },
  });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function row(window: Page, title: string) {
  return window.getByTestId("library-row").filter({ hasText: title });
}

test("opening a paper marks it being read, its last page marks it read, and a status set by hand stays", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-reading-"));
  const { app, window } = await launch(userDataDir);
  try {
    await window.getByTestId("open-pdf").setInputFiles(paperFile());
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
    await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "1");

    await window.getByTestId("nav-library").click();
    const paper = row(window, "eight-page-paper");
    await expect(paper.getByTestId("library-row-reading")).toHaveAttribute("data-reading", "reading");
    await expect(window.getByTestId("library-row-reading").first()).toBeVisible();

    await window.getByTestId("library-unread-filter").click();
    await expect(paper).toHaveCount(0);
    await expect(window.getByTestId("library-row").first()).toBeVisible();
    await window.screenshot({ path: test.info().outputPath("reading-unread-filter.png") });
    await window.getByTestId("library-unread-filter").click();

    await paper.click();
    await window.getByTestId("paper-read").click();
    for (let step = 0; step < 7; step += 1) {
      await reader.getByTitle("Next Page").click();
    }
    await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "8");
    await window.getByTestId("nav-library").click();
    await expect(paper.getByTestId("library-row-reading")).toHaveAttribute("data-reading", "read");
    await expect(window.getByTestId("paper-detail")).toBeVisible();

    await window.getByTestId("paper-reading-unread").click();
    await expect(window.getByTestId("paper-reading")).toHaveAttribute("data-reading", "unread");
    await expect(paper.getByTestId("library-row-reading")).toHaveAttribute("data-reading", "unread");
    await window.screenshot({ path: test.info().outputPath("reading-set-by-hand.png") });

    await window.getByTestId("reader-tab").filter({ hasText: "eight-page-paper" }).getByRole("tab").click();
    await reader.getByTitle("Previous Page").click();
    await reader.getByTitle("Next Page").click();
    await expect(window.getByTestId("reader-page")).toHaveAttribute("data-page", "8");
    await window.getByTestId("nav-library").click();
    await expect(paper.getByTestId("library-row-reading")).toHaveAttribute("data-reading", "unread");

    await window.getByTestId("library-unread-filter").click();
    await expect(paper).toHaveCount(1);
    await window.getByTestId("paper-reading-read").click();
    await expect(paper).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
