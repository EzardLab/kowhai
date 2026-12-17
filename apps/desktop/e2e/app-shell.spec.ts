import { _electron as electron, expect, test } from "@playwright/test";

test("opens on the empty library and moves between the screens", async () => {
  const app = await electron.launch({ args: ["."] });
  const window = await app.firstWindow();

  await expect(window.getByTestId("library-screen")).toBeVisible();
  await expect(window.getByTestId("library-empty")).toBeVisible();
  await expect(window.getByTestId("library-summary")).toHaveText("還沒有論文");
  await expect(window.getByTestId("library-error")).toHaveCount(0);
  await expect(window.getByTestId("nav-library")).toHaveAttribute("aria-current", "page");

  await window.getByTestId("library-empty").getByRole("button").click();
  await expect(window.getByTestId("reader-screen")).toBeVisible();
  await expect(window.getByTestId("reader-empty")).toBeVisible();
  await expect(window.getByTestId("app-crumb")).toHaveText("閱讀器");
  await expect(window.getByTestId("library-screen")).toHaveCount(0);

  await window.getByTestId("app-sync-status").click();
  await expect(window.getByTestId("sync-screen")).toBeVisible();
  await expect(window.getByTestId("reader-screen")).toBeHidden();
  await expect(window.getByTestId("nav-sync")).toHaveAttribute("aria-current", "page");

  await window.getByTestId("nav-library").click();
  await expect(window.getByTestId("library-screen")).toBeVisible();
  await window.screenshot({ path: test.info().outputPath("library-empty.png") });

  await app.close();
});

test("lists, selects and searches the sample library", async () => {
  const app = await electron.launch({ args: ["."] });
  const window = await app.firstWindow();
  await window.evaluate("location.hash = '#/library?sample'");

  const rows = window.getByTestId("library-rows").locator(".k-paper-row");
  await expect(rows).toHaveCount(5);
  await expect(window.getByTestId("library-summary")).toHaveText("5 篇，7 筆 AI 擷取待確認");
  await expect(window.getByTestId("nav-library")).toContainText("5");

  await rows.nth(2).click();
  await expect(rows.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(window.getByTestId("paper-detail")).toContainText("Physics-informed neural networks");

  await window.getByTestId("library-search").fill("鉛");
  await expect(rows).toHaveCount(1);
  await window.getByTestId("library-search").fill("nothing like this");
  await expect(window.getByTestId("library-no-match")).toBeVisible();

  await window.getByTestId("nav-reader").click();
  await window.getByTestId("nav-library").click();
  await expect(window.getByTestId("library-rows").locator(".k-paper-row")).toHaveCount(5);

  await app.close();
});
