import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { KowhaiBridge } from "../src/shared/bridge";
import { writeClaimLibrary } from "./seed-library";
import { wideWindow } from "./wide-window";

declare global {
  var kowhai: KowhaiBridge;
}

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";
const searchKey = process.platform === "darwin" ? "Meta+K" : "Control+K";

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function pdfLine(window: Page, text: string) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: text }).first();
}

async function search(window: Page, query: string) {
  const palette = window.getByTestId("search-palette");
  const input = window.getByTestId("search-input");
  if (!(await palette.isVisible())) {
    await window.keyboard.press(searchKey);
    await expect(palette).toBeVisible();
    await expect.poll(() => window.evaluate("document.activeElement?.getAttribute('data-testid') ?? null")).toBe("search-input");
  }
  await input.fill(query);
  return palette;
}

test("Ctrl+K searches papers, AI claims, PDF text and notes, and Enter goes to the place", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-search-"));
  writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile()) }, [
    { text: "第六頁說明這句話可以被引用。", page: 5, exact: lineOnPageSix, confirmed: true },
    { text: "這則還沒有人確認。", page: 0, exact: "Page one opens the paper.", confirmed: false },
  ]);
  const { app, window: page } = await launch(userDataDir);
  try {
    await page.getByTestId("open-pdf").setInputFiles(paperFile());
    await expect(pdfLine(page, "Page one opens the paper.")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("nav-library").click();

    const palette = await search(page, "page");
    await expect(palette.getByTestId("search-group-paper").getByTestId("search-hit")).toContainText("Eight page paper");
    const claims = palette.getByTestId("search-group-claim").getByTestId("search-hit");
    await expect(claims).toHaveCount(2);
    await expect(claims.filter({ hasText: "sixth page" }).getByTestId("search-hit-badge")).toHaveText("已確認");
    await expect(claims.filter({ hasText: "Page one opens" }).getByTestId("search-hit-badge")).toHaveText("待確認");
    await expect(palette.getByTestId("search-group-pdf-text").getByTestId("search-hit").first()).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: test.info().outputPath("search-groups.png") });

    await search(page, "sixth page");
    const textHit = palette.getByTestId("search-group-pdf-text").getByTestId("search-hit");
    await expect(textHit).toHaveCount(1, { timeout: 30_000 });
    await expect(textHit.getByTestId("search-hit-meta")).toHaveText("Eight page paper · 第 6 頁");
    await expect(palette.getByTestId("search-hit").first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(textHit).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(palette).toBeHidden();
    await expect(page.getByTestId("app-root")).toHaveAttribute("data-screen", "reader");
    await expect(pdfLine(page, lineOnPageSix)).toBeInViewport({ timeout: 30_000 });
    await page.screenshot({ path: test.info().outputPath("search-landed.png") });

    await pdfLine(page, lineOnPageSix).click();
    await page.keyboard.press(searchKey);
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();

    await page.getByTestId("reader-panel-note").click();
    await page.getByTestId("reader-note").getByTestId("note-editor").click();
    await page.keyboard.type("Compare with the thermal loop data.");
    await page.getByTestId("reader-panel-marks").click();
    await expect(page.getByTestId("reader-note")).toBeHidden();
    await expect.poll(() => page.evaluate(() => globalThis.kowhai.search.library("thermal loop").then((found) => found.hits.length)), { timeout: 15_000 }).toBe(1);

    await search(page, "thermal loop");
    const noteHit = palette.getByTestId("search-group-note").getByTestId("search-hit");
    await expect(noteHit.getByTestId("search-hit-text")).toContainText("thermal loop");
    await page.keyboard.press("Enter");
    await expect(palette).toBeHidden();
    await expect(page.getByTestId("reader-panel-note")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("reader-note")).toBeVisible();

    await search(page, "zzzz nothing");
    await expect(page.getByTestId("search-status")).toContainText("找不到「zzzz nothing」");
    await page.getByTestId("search-backdrop").click({ position: { x: 5, y: 5 } });
    await expect(palette).toBeHidden();
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
