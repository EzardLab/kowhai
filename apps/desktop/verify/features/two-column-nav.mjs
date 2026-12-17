import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const shown = (locator) =>
  locator.waitFor({ state: "visible", timeout: 5_000 }).then(
    () => true,
    () => false,
  );
const hoverShows = async (target, selector) => {
  for (let tries = 0; tries < 3; tries += 1) {
    await target.hover();
    const visible = await target
      .locator(selector)
      .waitFor({ state: "visible", timeout: 2_000 })
      .then(
        () => true,
        () => false,
      );
    if (visible) {
      return true;
    }
  }
  return false;
};
const gone = (locator) =>
  locator.waitFor({ state: "detached", timeout: 5_000 }).then(
    () => true,
    () => false,
  );

async function resize(app, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    },
    { width, height },
  );
}

export async function twoColumnNavFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-nav-"));
  const shots = [];
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${join(root, "profile")}`], cwd: appDir });
    const window = await app.firstWindow();
    await resize(app, 1280, 800);
    await window.evaluate("location.hash = '#/library?sample'");
    const rail = window.getByTestId("app-nav");
    const column = window.getByTestId("folder-column");
    const peek = window.getByTestId("folder-peek");
    const popover = window.getByTestId("folder-popover");
    const crumb = window.getByTestId("app-crumb");
    const title = window.getByTestId("library-title");

    const columnOnLibrary = await shown(column);
    const railWidth = (await rail.boundingBox())?.width;
    const paused = await rail.getByTestId("rail-paused").getByRole("button").allTextContents();
    const allCount = await window.getByTestId("nav-all-papers").locator(".nav-item-detail").textContent();
    const tip = await hoverShows(window.getByTestId("nav-reader"), ".rail-tip");
    await window.getByTestId("nav-collection").filter({ hasText: "機器學習" }).click();
    const folderCrumb = await crumb.textContent();
    shots.push(await evidence.screenshot(window, "nav-rail-and-folders.png"));

    await window.getByTestId("nav-reader").click();
    const noColumnInReader = (await gone(column)) && (await peek.count()) === 0;
    await window.getByTestId("nav-library").click();
    const folderKept = (await shown(column)) && (await title.textContent()) === "機器學習";

    await window.getByTestId("nav-library").click();
    const collapsed = (await gone(column)) && ((await peek.textContent()) ?? "").includes("機器學習");
    await peek.click();
    const opened = await shown(popover);
    shots.push(await evidence.screenshot(window, "nav-folder-popover.png"));
    await popover.getByTestId("nav-all-papers").click();
    const picked = (await gone(popover)) && (await title.textContent()) === "全部論文";
    await peek.click();
    await window.keyboard.press("Escape");
    const escaped = await gone(popover);
    await peek.click();
    await window.getByTestId("folder-pin").click();
    const pinned = await shown(column);

    await resize(app, 900, 760);
    const narrowHidesColumn = (await gone(column)) && (await shown(peek));
    await peek.click();
    const narrowPopover = await shown(popover);
    shots.push(await evidence.screenshot(window, "nav-narrow-popover.png"));
    await window.getByTestId("library-screen").click({ position: { x: 400, y: 400 } });
    const outsideCloses = await gone(popover);
    const detail = window.getByTestId("library-detail");
    const detailHidden = (await detail.count()) === 0;
    await window.locator('[data-paper-id="sample-rom-review"]').click();
    const detailOver = (await shown(detail)) && (await detail.getAttribute("data-overlay")) === "true";
    await window.mouse.move(300, 700);
    shots.push(await evidence.screenshot(window, "nav-narrow-detail.png"));
    await window.keyboard.press("Escape");
    const detailEscaped = await gone(detail);
    await resize(app, 1280, 800);
    const wideAgain = await shown(column);

    return {
      checks: [
        { name: "the library shows the folders column beside the list", pass: columnOnLibrary, actual: columnOnLibrary },
        { name: "the icon rail is 48 px wide", pass: railWidth === 48, actual: railWidth },
        { name: "the paused AI sections sit below the divider", pass: paused.join("|") === "待確認|找論文", actual: paused },
        { name: "全部論文 counts every paper", pass: allCount === "5", actual: allCount },
        { name: "hovering a rail icon shows its name", pass: tip, actual: tip },
        { name: "picking a folder names it in the top bar", pass: folderCrumb === "書庫 / 機器學習", actual: folderCrumb },
        { name: "the reader has no folders column", pass: noColumnInReader, actual: noColumnInReader },
        { name: "going back to the library keeps the folder", pass: folderKept, actual: folderKept },
        { name: "clicking 書庫 again folds the column into a 資料夾 button", pass: collapsed, actual: collapsed },
        { name: "the 資料夾 button opens the folders over the list", pass: opened, actual: opened },
        { name: "picking from the list closes it", pass: picked, actual: picked },
        { name: "Escape closes the list", pass: escaped, actual: escaped },
        { name: "固定在左邊 puts the column back", pass: pinned, actual: pinned },
        { name: "a narrow window swaps the column for the 資料夾 button", pass: narrowHidesColumn, actual: narrowHidesColumn },
        { name: "the narrow window opens the folders over the list", pass: narrowPopover, actual: narrowPopover },
        { name: "clicking outside closes it", pass: outsideCloses, actual: outsideCloses },
        { name: "a narrow window hides the paper panel until a paper is picked", pass: detailHidden, actual: detailHidden },
        { name: "picking a paper opens its panel over the list", pass: detailOver, actual: detailOver },
        { name: "Escape closes the paper panel", pass: detailEscaped, actual: detailEscaped },
        { name: "widening the window brings the column back", pass: wideAgain, actual: wideAgain },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
