import { _electron as electron, expect, test } from "@playwright/test";

test("opens the app window", async () => {
  const app = await electron.launch({ args: ["."] });
  const window = await app.firstWindow();

  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((each) => each.isVisible())), { timeout: 15_000 })
    .toBe(true);
  await expect(window.getByTestId("app-root")).toBeVisible();
  await expect(window.getByTestId("platform")).toHaveText(process.platform);
  const version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
  await expect(window.getByTestId("app-version")).toHaveText(version);
  await window.screenshot({ path: test.info().outputPath("open-app.png") });

  await app.close();
});
