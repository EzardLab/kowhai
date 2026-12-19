import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { openLibrary, showAllPapers } from "./library-nav.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const exportFile = resolve(appDir, "../../packages/importer/test/fixtures/zotero/library.json");

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function launch(userDataDir, syncFolder) {
  const env = { ...process.env, KOWHAI_SYNC_FOLDER: syncFolder };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function syncNow(window) {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  const synced = await waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok");
  await openLibrary(window);
  return synced;
}

const row = (window, name) =>
  window.getByTestId("nav-collection-row").filter({ has: window.getByTestId("nav-collection").filter({ hasText: name }) });
const count = (window, name) => row(window, name).first().locator(".nav-item-detail").textContent({ timeout: 5_000 }).catch(() => null);
const names = (window) => window.getByTestId("nav-collection").locator(".nav-item-label").allTextContents();
const paper = (window, title) => window.getByTestId("library-rows").locator("[data-paper-id]").filter({ hasText: title });

async function newFolder(window, name, parent) {
  if (parent === undefined) {
    await window.getByTestId("nav-collection-new").click();
  } else {
    await row(window, parent).click({ button: "right" });
    await window.getByTestId("collection-menu-item").filter({ hasText: "新增子資料夾" }).click();
  }
  await window.getByTestId("nav-collection-name").fill(name);
  await window.getByTestId("nav-collection-name").press("Enter");
  return row(window, name).waitFor({ timeout: 5_000 }).then(
    () => true,
    () => false,
  );
}

export async function folderOrganizingFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-folders-"));
  const shared = join(root, "shared");
  const shots = [];
  let one;
  let two;
  try {
    one = await launch(join(root, "a"), shared);
    await one.window.getByTestId("nav-import").click();
    await one.window.getByTestId("import-file").setInputFiles(exportFile);
    await one.window.getByTestId("import-summary").filter({ hasText: "新增 20 篇" }).waitFor({ timeout: 15_000 });
    await openLibrary(one.window);

    const made = (await newFolder(one.window, "Reading list")) && (await newFolder(one.window, "This week", "Reading list"));
    await paper(one.window, "Deep learning").dragTo(row(one.window, "This week"));
    const dragged = await waitFor(async () => (await count(one.window, "This week")) === "1");
    await paper(one.window, "Attention Is All You Need").click({ button: "right" });
    shots.push(await evidence.screenshot(one.window, "folders-paper-menu.png"));
    await one.window.getByTestId("paper-menu-item").filter({ hasText: "Reading list" }).click();
    const added = await waitFor(async () => (await count(one.window, "Reading list")) === "2");

    await row(one.window, "Reading list").getByTestId("nav-collection-more").click();
    await one.window.getByTestId("collection-menu-item").filter({ hasText: "重新命名" }).click();
    await one.window.getByTestId("nav-collection-name").fill("To read");
    await one.window.getByTestId("nav-collection-name").press("Enter");
    const renamed = await waitFor(async () => (await names(one.window)).join("|") === "To read|This week");
    await row(one.window, "To read").getByTestId("nav-collection").click();
    const parentListed = await waitFor(
      async () =>
        (await one.window.getByTestId("library-title").textContent()) === "To read" &&
        (await one.window.getByTestId("library-rows").locator("[data-paper-id]").count()) === 2 &&
        (await paper(one.window, "Deep learning").count()) === 1,
    );
    shots.push(await evidence.screenshot(one.window, "folders-parent.png"));
    await row(one.window, "This week").getByTestId("nav-collection").click();
    const title = await one.window.getByTestId("library-title").textContent();
    shots.push(await evidence.screenshot(one.window, "folders-sidebar.png"));
    await paper(one.window, "Deep learning").click({ button: "right" });
    await one.window.getByTestId("paper-menu-item").filter({ hasText: "移出「This week」" }).click();
    const takenOut = await one.window.getByTestId("collection-empty").waitFor({ timeout: 5_000 }).then(
      () => true,
      () => false,
    );
    await showAllPapers(one.window);
    await paper(one.window, "Deep learning").dragTo(row(one.window, "This week"));
    await waitFor(async () => (await count(one.window, "This week")) === "1");
    const syncedA = await syncNow(one.window);

    two = await launch(join(root, "b"), shared);
    const syncedB = await syncNow(two.window);
    await two.window.getByTestId("nav-collection-toggle").first().click().catch(() => undefined);
    const arrived = await waitFor(
      async () => (await names(two.window)).join("|") === "To read|This week" && (await count(two.window, "To read")) === "2" && (await count(two.window, "This week")) === "1",
    );

    await newFolder(one.window, "From A");
    await newFolder(two.window, "From B");
    await row(one.window, "To read").click({ button: "right" });
    await one.window.getByTestId("collection-menu-item").filter({ hasText: "刪除" }).click();
    const question = await one.window.getByTestId("nav-collection-delete-confirm").textContent();
    shots.push(await evidence.screenshot(one.window, "folders-delete.png"));
    await one.window.getByTestId("nav-collection-delete").click();
    for (const side of [one, two, one]) {
      await syncNow(side.window);
    }
    const merged = await waitFor(async () => {
      const a = (await names(one.window)).join("|");
      const b = (await names(two.window)).join("|");
      return a === "From A|From B" && b === "From A|From B";
    });
    const papersLeft = await two.window.getByTestId("library-rows").locator("[data-paper-id]").count();
    shots.push(await evidence.screenshot(two.window, "folders-other-computer.png"));
    return {
      checks: [
        { name: "新增資料夾 and 新增子資料夾 make a folder and a subfolder", pass: made },
        { name: "dragging a paper onto a folder puts it there", pass: dragged },
        { name: "right-click 加入資料夾 puts a paper in a folder", pass: added },
        { name: "a folder counts and lists its subfolders' papers too", pass: added && parentListed },
        { name: "重新命名 renames a folder and the title follows", pass: renamed && title === "To read / This week", actual: title },
        { name: "移出 takes a paper out of the folder being viewed", pass: takenOut },
        { name: "the other computer gets the folders and their papers after a sync", pass: syncedA && syncedB && arrived },
        {
          name: "刪除 asks first, says the papers stay, and removes the subfolder too",
          pass: question?.includes("刪除「To read」？裡面 1 個子資料夾也會一起刪掉。論文會留在書庫。") === true,
          actual: question,
        },
        { name: "folders made on both computers before a sync are on both after it, and the delete arrives", pass: merged },
        { name: "every paper is still in the library after the delete", pass: papersLeft === 20, actual: papersLeft },
      ],
      screenshots: shots,
    };
  } finally {
    await one?.app.close();
    await two?.app.close();
    await rm(root, { recursive: true, force: true });
  }
}
