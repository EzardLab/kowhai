import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";

const slowRunnerWindowShowTimeout = 30_000;

test("opens the app window", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-open-"))}`] });
  const window = await app.firstWindow();

  await expect(window.getByTestId("app-root")).toBeVisible();
  await expect(window.getByTestId("platform")).toHaveText(process.platform);
  const version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
  await expect(window.getByTestId("app-version")).toHaveText(version);
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((each) => each.isVisible())), {
      timeout: slowRunnerWindowShowTimeout,
    })
    .toBe(true);
  await window.screenshot({ path: test.info().outputPath("open-app.png") });

  await app.close();
});
