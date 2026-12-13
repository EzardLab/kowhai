import { _electron as electron, expect, test } from "@playwright/test";

test("opens the app window", async () => {
  const app = await electron.launch({ args: ["."] });
  const window = await app.firstWindow();

  await expect(window.getByTestId("app-root")).toBeVisible();
  await expect(window.getByTestId("platform")).toHaveText(process.platform);
  await window.screenshot({ path: test.info().outputPath("open-app.png") });

  await app.close();
});
