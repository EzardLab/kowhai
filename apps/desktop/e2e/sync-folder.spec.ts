import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { KowhaiBridge } from "../src/shared/bridge";
import { wideWindow } from "./wide-window";

declare global {
  var kowhai: KowhaiBridge;
}

function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

interface Profile {
  readonly app: ElectronApplication;
  readonly window: Page;
}

async function launch(userDataDir: string, syncFolder: string, extraEnv: Record<string, string> = {}): Promise<Profile> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...baseEnv(), KOWHAI_SYNC_FOLDER: syncFolder, ...extraEnv },
  });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-sync").click();
  await expect(window.getByTestId("test-note")).toBeEnabled();
  return { app, window };
}

async function typeNote(window: Page, text: string): Promise<void> {
  await window.getByTestId("test-note").fill(text);
  await expect.poll(() => window.evaluate(() => globalThis.kowhai.library.getNote())).toBe(text);
}

async function syncNow(window: Page): Promise<void> {
  await window.getByTestId("sync-now").click();
  await expect(window.getByTestId("sync-status")).toHaveAttribute("data-state", "ok");
}

test("two profiles edit the same note offline and end up with both edits", async () => {
  const shared = mkdtempSync(join(tmpdir(), "kowhai-e2e-shared-"));
  const offlineA = join(shared, "offline-a");
  const offlineB = join(shared, "offline-b");
  const dirA = mkdtempSync(join(tmpdir(), "kowhai-e2e-a-"));
  const dirB = mkdtempSync(join(tmpdir(), "kowhai-e2e-b-"));

  const a = await launch(dirA, shared);
  await typeNote(a.window, "shared note");
  await syncNow(a.window);
  await a.app.close();

  const b = await launch(dirB, shared);
  await syncNow(b.window);
  await expect(b.window.getByTestId("test-note")).toHaveValue("shared note");
  await b.app.close();

  const aOffline = await launch(dirA, offlineA);
  await typeNote(aOffline.window, "A: shared note");
  await aOffline.app.close();
  const bOffline = await launch(dirB, offlineB);
  await typeNote(bOffline.window, "shared note :B");
  await bOffline.app.close();

  const aOnline = await launch(dirA, shared);
  await expect(aOnline.window.getByTestId("test-note")).toHaveValue("A: shared note");
  await syncNow(aOnline.window);
  const bOnline = await launch(dirB, shared);
  await syncNow(bOnline.window);
  await expect(bOnline.window.getByTestId("test-note")).toHaveValue("A: shared note :B");
  await syncNow(aOnline.window);
  await expect(aOnline.window.getByTestId("test-note")).toHaveValue("A: shared note :B");
  await aOnline.window.screenshot({ path: test.info().outputPath("sync-folder.png") });
  await aOnline.app.close();
  await bOnline.app.close();
});

test("a second profile gets an edit by itself, without pressing sync", async () => {
  const shared = mkdtempSync(join(tmpdir(), "kowhai-e2e-auto-"));
  const quick = { KOWHAI_SYNC_INTERVAL_MS: "1000" };
  const a = await launch(mkdtempSync(join(tmpdir(), "kowhai-e2e-auto-a-")), shared, quick);
  const b = await launch(mkdtempSync(join(tmpdir(), "kowhai-e2e-auto-b-")), shared, quick);
  await typeNote(a.window, "typed on A only");
  await expect(b.window.getByTestId("test-note")).toHaveValue("typed on A only", { timeout: 15_000 });
  await expect(b.window.getByTestId("sync-status")).toHaveAttribute("data-state", "ok");
  const overview = await b.window.evaluate(() => globalThis.kowhai.sync.overview());
  expect(overview).toMatchObject({ autoSync: true, failuresInARow: 0 });
  expect(overview.lastSyncedAt).not.toBeNull();
  await expect(b.window.getByTestId("sync-schedule")).toContainText("上次同步：剛剛");
  await expect(b.window.getByTestId("auto-sync")).toBeChecked();
  await a.app.close();
  await b.app.close();
});

test("turning automatic sync off stops background syncs and is kept after a restart", async () => {
  const shared = mkdtempSync(join(tmpdir(), "kowhai-e2e-manual-"));
  const dirA = mkdtempSync(join(tmpdir(), "kowhai-e2e-manual-a-"));
  const quick = { KOWHAI_SYNC_INTERVAL_MS: "1000" };
  const a = await launch(dirA, shared, quick);
  await a.window.getByTestId("auto-sync").uncheck();
  await expect(a.window.getByTestId("sync-schedule")).toContainText("自動同步已關閉");
  const setting = join(dirA, "auto-sync");
  await expect.poll(() => (existsSync(setting) ? readFileSync(setting, "utf8").trim() : "")).toBe("off");
  await a.app.close();

  const again = await launch(dirA, shared, quick);
  await expect(again.window.getByTestId("auto-sync")).not.toBeChecked();
  const b = await launch(mkdtempSync(join(tmpdir(), "kowhai-e2e-manual-b-")), shared, quick);
  await typeNote(b.window, "typed on B");
  await b.window.evaluate(() => globalThis.kowhai.library.syncNow());
  await expect.poll(() => readdirSync(shared).length).toBeGreaterThanOrEqual(2);
  await again.window.waitForTimeout(2_500);
  await expect(again.window.getByTestId("test-note")).toHaveValue("");
  await syncNow(again.window);
  await expect(again.window.getByTestId("test-note")).toHaveValue("typed on B");
  await again.app.close();
  await b.app.close();
});

test("a PDF opened in the reader on one profile reaches the other through the sync folder", async () => {
  const shared = mkdtempSync(join(tmpdir(), "kowhai-e2e-pdf-shared-"));
  const dirA = mkdtempSync(join(tmpdir(), "kowhai-e2e-pdf-a-"));
  const dirB = mkdtempSync(join(tmpdir(), "kowhai-e2e-pdf-b-"));
  const fixture = join(test.info().project.testDir, "fixtures/sample-paper.pdf");
  const bytes = readFileSync(fixture);
  const name = `${createHash("sha256").update(bytes).digest("hex")}.pdf`;

  const a = await launch(dirA, shared);
  await a.window.getByTestId("nav-reader").click();
  await a.window.getByTestId("open-pdf").setInputFiles(fixture);
  await expect(a.window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await expect.poll(() => existsSync(join(dirA, "papers", name))).toBe(true);
  await a.window.getByTestId("nav-sync").click();
  await syncNow(a.window);
  await a.app.close();
  expect(readFileSync(join(shared, "papers", name)).equals(bytes)).toBe(true);

  const b = await launch(dirB, shared);
  await syncNow(b.window);
  await expect.poll(() => existsSync(join(dirB, "papers", name))).toBe(true);
  expect(readFileSync(join(dirB, "papers", name)).equals(bytes)).toBe(true);

  await b.window.getByTestId("nav-reader").click();
  await expect(b.window.getByTestId("reader-empty")).toBeVisible();
  const shelf = b.window.getByTestId("reader-shelf-paper");
  await expect(shelf).toHaveCount(1);
  await expect(shelf).toContainText("sample-paper");
  await b.window.screenshot({ path: test.info().outputPath("reader-shelf.png") });
  await shelf.click();
  await expect(b.window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await b.app.close();
});

test("the library opens a PDF that was synced from the other profile", async () => {
  const shared = mkdtempSync(join(tmpdir(), "kowhai-e2e-open-shared-"));
  const dirA = mkdtempSync(join(tmpdir(), "kowhai-e2e-open-a-"));
  const dirB = mkdtempSync(join(tmpdir(), "kowhai-e2e-open-b-"));
  const fixture = join(test.info().project.testDir, "fixtures/sample-paper.pdf");
  const name = `${createHash("sha256").update(readFileSync(fixture)).digest("hex")}.pdf`;

  const a = await launch(dirA, shared);
  await a.window.getByTestId("nav-reader").click();
  await a.window.getByTestId("open-pdf").setInputFiles(fixture);
  await expect(a.window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await a.window.getByTestId("nav-sync").click();
  await syncNow(a.window);
  await a.app.close();

  const b = await launch(dirB, shared);
  await syncNow(b.window);
  await expect.poll(() => existsSync(join(dirB, "papers", name))).toBe(true);
  rmSync(join(dirB, "papers", name));

  await b.window.getByTestId("nav-library").click();
  await b.window.getByRole("button", { name: /sample-paper/u }).click();
  await b.window.getByTestId("paper-read").click();
  await expect(b.window.getByTestId("reader-notice")).toContainText("還沒同步到這台電腦");
  await expect(b.window.getByTestId("reader-frame")).toHaveCount(0);

  await b.window.getByTestId("nav-sync").click();
  await syncNow(b.window);
  await expect.poll(() => existsSync(join(dirB, "papers", name))).toBe(true);
  await b.window.getByTestId("nav-library").click();
  await b.window.getByRole("button", { name: /sample-paper/u }).click();
  await b.window.getByTestId("paper-read").click();
  await expect(b.window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await expect(b.window.getByTestId("reader-frame")).toBeVisible();
  await expect(b.window.getByTestId("reader-notice")).toHaveCount(0);
  await b.app.close();
});

test("sync is off without a sync folder", async () => {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-off-"))}`],
    env: Object.fromEntries(Object.entries(baseEnv()).filter(([key]) => key !== "KOWHAI_SYNC_FOLDER")),
  });
  const window = await app.firstWindow();
  await expect(window.getByTestId("app-sync-status")).toHaveText("同步已關閉");
  await window.getByTestId("nav-sync").click();
  await expect(window.getByTestId("sync-status")).toHaveText("同步已關閉");
  await expect(window.getByTestId("sync-now")).toBeDisabled();
  await app.close();
});
