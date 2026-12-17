import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import type { KowhaiBridge } from "../src/shared/bridge";
import { writeSeedDevice } from "./seed-library";

declare global {
  var kowhai: KowhaiBridge;
}

function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

async function syncNow(window: Page): Promise<void> {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  await expect(window.getByTestId("sync-status")).toHaveAttribute("data-state", "ok");
}

function latestPaperCount(window: Page): Promise<number | undefined> {
  return window.evaluate(async () => {
    const saved = await globalThis.kowhai.versions.save("");
    return saved.counts.papers;
  });
}

test("saves a version, exports the library to a folder and restores the version", async () => {
  const syncFolder = mkdtempSync(join(tmpdir(), "kowhai-e2e-versions-sync-"));
  const exportParent = mkdtempSync(join(tmpdir(), "kowhai-e2e-versions-export-"));
  const userData = mkdtempSync(join(tmpdir(), "kowhai-e2e-versions-"));
  writeSeedDevice(syncFolder, "seed-a", ["Attention is all you need"]);

  const app = await electron.launch({
    args: [".", `--user-data-dir=${userData}`],
    env: { ...baseEnv(), KOWHAI_SYNC_FOLDER: syncFolder, KOWHAI_EXPORT_FOLDER: exportParent },
  });
  const window = await app.firstWindow();
  await syncNow(window);

  await window.getByTestId("nav-versions").click();
  await expect(window.getByTestId("versions-screen")).toBeVisible();
  await window.getByTestId("version-label").fill("one paper");
  await window.getByTestId("version-save").click();
  const saved = window.getByTestId("version-item").filter({ hasText: "one paper" });
  await expect(saved).toHaveCount(1);
  const savedId = await saved.getAttribute("data-version");

  await window.getByTestId("export-folder").click();
  await expect(window.getByTestId("versions-message")).toContainText("kowhai-library");
  await expect(window.getByTestId("versions-error")).toHaveCount(0);
  expect(existsSync(join(exportParent, "kowhai-library", "kowhai-export.json"))).toBe(true);
  expect(existsSync(join(exportParent, "kowhai-library", ".git"))).toBe(true);

  writeSeedDevice(syncFolder, "seed-b", ["Deep learning"]);
  await syncNow(window);

  await window.getByTestId("nav-versions").click();
  const item = window.locator(`[data-testid="version-item"][data-version="${savedId ?? ""}"]`);
  await item.getByTestId("version-restore").click();
  await item.getByTestId("version-restore-cancel").click();
  await expect(item.getByTestId("version-restore-confirm")).toHaveCount(0);
  await item.getByTestId("version-restore").click();
  await item.getByTestId("version-restore-confirm").click();
  await expect(window.getByTestId("versions-message")).toContainText("書庫現在有 1 篇論文");
  const backup = window.locator('[data-testid="version-item"][data-reason="before-restore"]');
  await expect(backup).toHaveCount(1);
  const backupPapers = await window.evaluate(async () => {
    const versions = await globalThis.kowhai.versions.list();
    return versions.find((version) => version.reason === "before-restore")?.counts.papers;
  });
  expect(backupPapers).toBe(2);
  expect(await latestPaperCount(window)).toBe(1);

  await app.close();
});
