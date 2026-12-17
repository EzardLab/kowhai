import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { writeSeedDevice } from "./seed-library";

function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

test("scrolls a library of 320 papers down to the last one with the mouse wheel", async () => {
  const syncFolder = mkdtempSync(join(tmpdir(), "kowhai-e2e-scroll-sync-"));
  const userData = mkdtempSync(join(tmpdir(), "kowhai-e2e-scroll-"));
  const titles = Array.from({ length: 320 }, (_, index) => `Paper ${String(index + 1).padStart(3, "0")}`);
  writeSeedDevice(syncFolder, "seed-scroll", titles);

  const app = await electron.launch({
    args: [".", `--user-data-dir=${userData}`],
    env: { ...baseEnv(), KOWHAI_SYNC_FOLDER: syncFolder },
  });
  const window = await app.firstWindow();
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  await expect(window.getByTestId("sync-status")).toHaveAttribute("data-state", "ok");

  await window.getByTestId("nav-library").click();
  const list = window.locator(".library-list");
  const rows = window.getByTestId("library-rows");
  await expect(rows.locator(":scope > *")).toHaveCount(320);
  const last = rows.locator(":scope > *").last();

  const listBottom = async (): Promise<number> => {
    const box = await list.boundingBox();
    return box === null ? 0 : box.y + box.height;
  };
  const lastBottom = async (): Promise<number> => {
    const box = await last.boundingBox();
    return box === null ? Number.POSITIVE_INFINITY : box.y + box.height;
  };
  expect(await lastBottom()).toBeGreaterThan(await listBottom());

  await rows.locator(":scope > *").first().hover();
  for (let step = 0; step < 20 && (await lastBottom()) > (await listBottom()); step += 1) {
    await window.mouse.wheel(0, 5000);
    await window.waitForTimeout(100);
  }
  expect(await lastBottom()).toBeLessThanOrEqual(await listBottom());
  await expect(last).toBeVisible();
  const firstBox = await rows.locator(":scope > *").first().boundingBox();
  const listBox = await list.boundingBox();
  expect(firstBox?.y ?? 0).toBeLessThan(listBox?.y ?? 0);
  await window.screenshot({ path: test.info().outputPath("library-scroll.png") });

  await app.close();
});
