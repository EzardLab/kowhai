import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { KowhaiBridge } from "../src/shared/bridge";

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

async function launch(userDataDir: string, syncFolder: string): Promise<Profile> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...baseEnv(), KOWHAI_SYNC_FOLDER: syncFolder },
  });
  const window = await app.firstWindow();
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
  const offline = join(shared, "missing", "offline");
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

  const aOffline = await launch(dirA, offline);
  await typeNote(aOffline.window, "A: shared note");
  await aOffline.app.close();
  const bOffline = await launch(dirB, offline);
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
