import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { writeSeedDevice } from "./seed-library";

function baseEnv(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

async function openProfile(syncFolder: string, name: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), `kowhai-e2e-folders-${name}-`))}`],
    env: { ...baseEnv(), KOWHAI_SYNC_FOLDER: syncFolder },
  });
  const window = await app.firstWindow();
  await syncNow(window);
  return { app, window };
}

async function syncNow(window: Page): Promise<void> {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  await expect(window.getByTestId("sync-status")).toHaveAttribute("data-state", "ok");
  await window.getByTestId("nav-library").click();
}

const folder = (window: Page, name: string) =>
  window.getByTestId("nav-collection-row").filter({ has: window.getByTestId("nav-collection").filter({ hasText: name }) });
const paper = (window: Page, title: string) => window.getByTestId("library-rows").locator("[data-paper-id]").filter({ hasText: title });
const count = (window: Page, name: string) => folder(window, name).locator(".nav-item-detail");

test("makes, fills, renames and deletes folders in the side bar, and the papers stay", async () => {
  const syncFolder = mkdtempSync(join(tmpdir(), "kowhai-e2e-folders-sync-"));
  writeSeedDevice(syncFolder, "seed-folders", ["Alpha paper", "Beta paper", "Gamma paper"]);
  const { app, window } = await openProfile(syncFolder, "one");
  await expect(window.getByTestId("library-rows").locator(":scope > *")).toHaveCount(3);
  await expect(window.getByTestId("nav-collections-empty")).toHaveText("還沒有資料夾");

  await window.getByTestId("nav-collection-new").click();
  await window.getByTestId("nav-collection-name").fill("Reactors");
  await window.getByTestId("nav-collection-name").press("Enter");
  await expect(folder(window, "Reactors")).toBeVisible();

  await window.getByTestId("nav-collection-new").click();
  await window.getByTestId("nav-collection-name").fill("reactors");
  await window.getByTestId("nav-collection-name").press("Enter");
  await expect(window.getByTestId("nav-collection-error")).toHaveText("這一層已經有叫「reactors」的資料夾");
  await window.getByTestId("nav-collection-name").press("Escape");
  await expect(window.getByTestId("nav-collection-name")).toHaveCount(0);
  await expect(window.getByTestId("nav-collection")).toHaveCount(1);

  await folder(window, "Reactors").click({ button: "right" });
  await window.getByTestId("collection-menu-item").filter({ hasText: "新增子資料夾" }).click();
  await window.getByTestId("nav-collection-name").fill("Sodium");
  await window.getByTestId("nav-collection-name").press("Enter");
  await expect(folder(window, "Sodium")).toBeVisible();
  await expect(folder(window, "Sodium")).toHaveAttribute("aria-level", "2");

  await paper(window, "Alpha paper").dragTo(folder(window, "Sodium"));
  await expect(count(window, "Sodium")).toHaveText("1");
  await expect(count(window, "Reactors")).toHaveText("1");
  await expect(window.getByTestId("nav-collection-status")).toHaveText("已把論文加入「Reactors / Sodium」");

  await paper(window, "Beta paper").click({ button: "right" });
  const menu = window.getByTestId("paper-menu");
  await expect(menu.getByTestId("paper-menu-item")).toHaveText(["Reactors", "Sodium", "複製 APA 引用", "複製 BibTeX"]);
  await menu.getByTestId("paper-menu-item").filter({ hasText: "Reactors" }).click();
  await expect(count(window, "Reactors")).toHaveText("2");
  await paper(window, "Alpha paper").click({ button: "right" });
  await expect(menu.locator('[aria-checked="true"]')).toHaveText("✓Sodium");
  await window.screenshot({ path: test.info().outputPath("folders.png") });
  await window.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await folder(window, "Reactors").getByTestId("nav-collection").click();
  await expect(window.getByTestId("library-title")).toHaveText("Reactors");
  await expect(window.getByTestId("library-rows").locator("[data-paper-id]")).toHaveCount(2);
  await expect(paper(window, "Alpha paper")).toBeVisible();
  await window.screenshot({ path: test.info().outputPath("parent-folder.png") });

  await folder(window, "Sodium").getByTestId("nav-collection").click();
  await expect(window.getByTestId("library-title")).toHaveText("Reactors / Sodium");
  await paper(window, "Alpha paper").click({ button: "right" });
  await menu.getByTestId("paper-menu-item").filter({ hasText: "移出「Sodium」" }).click();
  await expect(window.getByTestId("collection-empty")).toBeVisible();
  await expect(count(window, "Sodium")).toHaveText("0");

  await folder(window, "Reactors").getByTestId("nav-collection-more").click();
  await window.getByTestId("collection-menu-item").filter({ hasText: "重新命名" }).click();
  await window.getByTestId("nav-collection-name").fill("Fast reactors");
  await window.getByTestId("nav-collection-name").press("Enter");
  await expect(folder(window, "Fast reactors")).toBeVisible();
  await expect(window.getByTestId("library-title")).toHaveText("Fast reactors / Sodium");

  await folder(window, "Fast reactors").click({ button: "right" });
  await window.getByTestId("collection-menu-item").filter({ hasText: "刪除" }).click();
  await expect(window.getByTestId("nav-collection-delete-confirm")).toContainText(
    "刪除「Fast reactors」？裡面 1 個子資料夾也會一起刪掉。論文會留在書庫。",
  );
  await window.getByTestId("nav-collection-delete").click();
  await expect(window.getByTestId("nav-collections-empty")).toBeVisible();
  await expect(window.getByTestId("library-title")).toHaveText("全部論文");
  await expect(window.getByTestId("library-rows").locator(":scope > *")).toHaveCount(3);

  await app.close();
});

test("folder changes made on two computers before they sync all arrive on both", async () => {
  const syncFolder = mkdtempSync(join(tmpdir(), "kowhai-e2e-folders-two-"));
  writeSeedDevice(syncFolder, "seed-two", ["Alpha paper", "Beta paper"]);
  const one = await openProfile(syncFolder, "a");
  await one.window.getByTestId("nav-collection-new").click();
  await one.window.getByTestId("nav-collection-name").fill("Shared");
  await one.window.getByTestId("nav-collection-name").press("Enter");
  await paper(one.window, "Alpha paper").dragTo(folder(one.window, "Shared"));
  await expect(count(one.window, "Shared")).toHaveText("1");
  await syncNow(one.window);

  const two = await openProfile(syncFolder, "b");
  await expect(count(two.window, "Shared")).toHaveText("1");

  await paper(one.window, "Beta paper").dragTo(folder(one.window, "Shared"));
  await one.window.getByTestId("nav-collection-new").click();
  await one.window.getByTestId("nav-collection-name").fill("From one");
  await one.window.getByTestId("nav-collection-name").press("Enter");
  await two.window.getByTestId("nav-collection-new").click();
  await two.window.getByTestId("nav-collection-name").fill("From two");
  await two.window.getByTestId("nav-collection-name").press("Enter");
  await paper(two.window, "Beta paper").dragTo(folder(two.window, "From two"));

  for (const side of [one, two, one]) {
    await syncNow(side.window);
  }
  for (const side of [one, two]) {
    await expect(side.window.getByTestId("nav-collection").locator(".nav-item-label")).toHaveText(["From one", "From two", "Shared"]);
    await expect(count(side.window, "Shared")).toHaveText("2");
    await expect(count(side.window, "From two")).toHaveText("1");
  }
  await one.app.close();
  await two.app.close();
});
