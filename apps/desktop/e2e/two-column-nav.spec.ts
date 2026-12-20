import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";

async function resize(app: ElectronApplication, width: number, height: number): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    },
    { width, height },
  );
}

test("the icon rail moves between sections and the folders column shows only on the library", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-nav-"))}`] });
  const window = await app.firstWindow();
  await resize(app, 1280, 800);
  await window.evaluate("location.hash = '#/library?sample'");

  const rail = window.getByTestId("app-nav");
  const column = window.getByTestId("folder-column");
  await expect(rail.getByRole("button", { name: "書庫" })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByTestId("rail-paused").getByRole("button")).toHaveText(["任務", "找論文", "比較表"]);
  expect((await rail.boundingBox())?.width).toBe(48);
  await expect(column).toBeVisible();
  await expect(window.getByTestId("nav-all-papers")).toContainText("5");
  await expect(window.getByTestId("nav-unfiled")).toContainText("0");
  await expect(window.getByTestId("library-title")).toHaveText("全部論文");

  await window.getByTestId("nav-sync").hover();
  await expect(window.getByTestId("nav-sync").locator(".rail-tip")).toBeVisible();
  await expect(window.getByTestId("nav-sync").locator(".rail-tip")).toContainText("同步");

  await window.getByTestId("nav-collection").filter({ hasText: "機器學習" }).click();
  await expect(window.getByTestId("library-title")).toHaveText("機器學習");
  await expect(window.getByTestId("nav-library")).toHaveAttribute("aria-current", "page");
  await window.screenshot({ path: test.info().outputPath("nav-library.png") });

  await window.getByTestId("nav-sync").click();
  await expect(window.getByTestId("sync-screen")).toBeVisible();
  await expect(column).toHaveCount(0);
  await expect(window.getByTestId("folder-peek")).toHaveCount(0);

  await window.getByTestId("nav-library").click();
  await expect(column).toBeVisible();
  await expect(window.getByTestId("library-title")).toHaveText("機器學習");

  await window.getByTestId("nav-library").click();
  await expect(column).toHaveCount(0);
  const peek = window.getByTestId("folder-peek");
  await expect(peek).toContainText("機器學習");
  await peek.click();
  const popover = window.getByTestId("folder-popover");
  await expect(popover).toBeVisible();
  await window.screenshot({ path: test.info().outputPath("nav-popover.png") });
  await popover.getByTestId("nav-all-papers").click();
  await expect(popover).toHaveCount(0);
  await expect(window.getByTestId("library-title")).toHaveText("全部論文");

  await peek.click();
  await window.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await peek.click();
  await window.getByTestId("folder-pin").click();
  await expect(column).toBeVisible();
  await expect(peek).toHaveCount(0);

  await window.getByTestId("folder-collapse").click();
  await expect(column).toHaveCount(0);
  await window.getByTestId("nav-library").click();
  await expect(column).toBeVisible();

  await window.getByTestId("nav-unfiled").click();
  await expect(window.getByTestId("collection-empty")).toHaveText("每篇論文都在資料夾裡了。");

  await app.close();
});

test("a narrow window keeps the folders in a list over the library", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-nav-narrow-"))}`] });
  const window = await app.firstWindow();
  await window.evaluate("location.hash = '#/library?sample'");
  await expect(window.getByTestId("folder-column")).toBeVisible();

  await resize(app, 900, 760);
  await expect(window.getByTestId("folder-column")).toHaveCount(0);
  const peek = window.getByTestId("folder-peek");
  await expect(peek).toBeVisible();

  await window.getByTestId("nav-library").click();
  const popover = window.getByTestId("folder-popover");
  await expect(popover).toBeVisible();
  await expect(window.getByTestId("folder-pin")).toHaveCount(0);
  await window.screenshot({ path: test.info().outputPath("nav-narrow.png") });

  await window.getByTestId("library-screen").click({ position: { x: 400, y: 400 } });
  await expect(popover).toHaveCount(0);

  const rows = window.getByTestId("library-rows");
  const listWidth = (await rows.boundingBox())?.width ?? 0;
  expect(listWidth).toBeGreaterThan(700);
  await window.locator('[data-paper-id="sample-rom-review"]').click();
  await expect(rows.getByTestId("paper-detail")).toContainText("反應器數位分身");
  expect((await rows.boundingBox())?.width ?? 0).toBeGreaterThan(700);
  await window.screenshot({ path: test.info().outputPath("nav-narrow-detail.png") });

  await peek.click();
  await popover.getByTestId("nav-collection").filter({ hasText: "熱流" }).click();
  await expect(popover).toHaveCount(0);
  await expect(window.getByTestId("library-title")).toHaveText("熱流");

  await resize(app, 1280, 800);
  await expect(window.getByTestId("folder-column")).toBeVisible();
  await expect(peek).toHaveCount(0);

  await app.close();
});
