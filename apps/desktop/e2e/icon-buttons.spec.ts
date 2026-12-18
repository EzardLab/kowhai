import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

test("tool buttons are named icons with a tooltip on hover and keyboard focus", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-icons-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });

    const bar = window.locator(".reader-bar");
    for (const name of ["單頁", "雙頁", "更多檢視", "閱讀模式", "收起標註欄"]) {
      const button = bar.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      await expect(button).toHaveText("");
      const box = await button.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(28);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(28);
    }

    const tip = window.getByTestId("icon-tip");
    await window.getByTestId("reader-reading-mode").hover();
    await expect(tip).toContainText("閱讀模式");
    await window.mouse.move(600, 600);
    await expect(tip).toHaveCount(0);

    await window.getByTestId("reader-spread-single").focus();
    await window.keyboard.press("Tab");
    const focused = await window.evaluate<string>("document.activeElement?.getAttribute('aria-label') ?? ''");
    expect(focused).not.toBe("");
    await expect(tip).toContainText(focused);
    await window.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);

    await window.getByTestId("reader-panel-toggle").click();
    await expect(window.getByTestId("reader-panel-toggle")).toHaveAttribute("aria-label", "顯示標註欄（0 個標註）");
    await expect(window.getByTestId("reader-panel-toggle").locator(".k-icon-button-badge")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
