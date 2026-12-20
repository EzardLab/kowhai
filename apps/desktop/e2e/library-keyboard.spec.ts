import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

async function openFile(window: Page, name: string) {
  await window.getByTestId("open-pdf").setInputFiles(fixture(name));
  await expect(window.getByTestId("open-pdf-name")).toHaveText(name);
  const viewer = window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');
  await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
}

test("moves through the library, shows details and searches with the keyboard", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-library-keys-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.evaluate("location.hash = '#/library?sample'");
    const rows = window.getByTestId("library-row");
    await expect(rows).toHaveCount(5);
    const selected = window.locator('[data-testid="library-row"][data-selected="true"]');
    const detail = window.getByTestId("paper-detail");
    const search = window.getByTestId("library-search");

    await window.keyboard.press("j");
    await expect(rows.nth(0)).toHaveAttribute("data-selected", "true");
    await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "true");
    await expect(detail).toBeVisible();

    await window.keyboard.press("Space");
    await expect(detail).toHaveCount(0);
    await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "false");
    await expect(selected).toHaveCount(1);

    await window.keyboard.press("ArrowDown");
    await window.keyboard.press("j");
    await expect(rows.nth(2)).toHaveAttribute("data-selected", "true");
    await expect(detail).toHaveCount(0);
    await window.keyboard.press("k");
    await window.keyboard.press("ArrowUp");
    await expect(rows.nth(0)).toHaveAttribute("data-selected", "true");

    await window.keyboard.press("Space");
    await expect(detail).toBeVisible();
    await window.screenshot({ path: test.info().outputPath("library-keyboard.png") });

    await window.keyboard.press("/");
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await window.keyboard.type("jk");
    await expect(search).toHaveValue("jk");

    await window.keyboard.press("Escape");
    await expect(search).toHaveValue("");
    await expect(search).not.toBeFocused();
    await expect(rows.nth(0)).toHaveAttribute("data-selected", "true");
    await window.keyboard.press("Escape");
    await expect(selected).toHaveCount(0);
    await expect(detail).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("Enter opens the selected paper in its tab", async () => {
  test.setTimeout(120_000);
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-library-enter-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await openFile(window, "eight-page-paper.pdf");
    await openFile(window, "sample-paper.pdf");
    const tabs = window.getByTestId("reader-tab");
    await tabs.filter({ hasText: "eight-page-paper.pdf" }).getByTestId("reader-tab-close").click();
    await expect(tabs).toHaveCount(1);

    await window.getByTestId("home-tab").getByRole("tab").click();
    const eightPage = window.getByTestId("library-rows").getByRole("button", { name: /eight-page-paper/u });
    await expect(eightPage).toBeVisible();
    console.log("focused before keys:", await window.evaluate("document.activeElement?.outerHTML.slice(0, 160) ?? 'none'"));
    for (let step = 0; step < 2 && (await eightPage.getAttribute("data-selected")) !== "true"; step += 1) {
      await window.keyboard.press("j");
    }
    await expect(eightPage).toHaveAttribute("data-selected", "true");

    await window.keyboard.press("Enter");
    await expect(tabs).toHaveText(["sample-paper.pdf", "eight-page-paper.pdf"]);
    await expect(window.getByTestId("open-pdf-name")).toHaveText("eight-page-paper.pdf");
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
