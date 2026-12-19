import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";

test("opens on the empty library and moves between the screens", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-shell-"))}`] });
  const window = await app.firstWindow();

  await expect(window.getByTestId("library-screen")).toBeVisible();
  await expect(window.getByTestId("library-empty")).toBeVisible();
  await expect(window.getByTestId("library-summary")).toHaveText("還沒有論文");
  await expect(window.getByTestId("library-error")).toHaveCount(0);
  await expect(window.getByTestId("nav-library")).toHaveAttribute("aria-current", "page");

  const chooser = window.waitForEvent("filechooser");
  await window.getByTestId("library-empty").getByRole("button").click();
  await (await chooser).setFiles(join(test.info().project.testDir, "fixtures/sample-paper.pdf"));
  await expect(window.getByTestId("reader-screen")).toBeVisible();
  await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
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
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-shell-"))}`] });
  const window = await app.firstWindow();
  await window.evaluate("location.hash = '#/library?sample'");

  const rows = window.getByTestId("library-rows").getByTestId("library-row");
  await expect(rows).toHaveCount(5);
  await expect(window.getByTestId("library-summary")).toHaveText("5 篇，4 篇有 PDF，7 筆 AI 擷取待確認");
  await expect(window.getByTestId("nav-all-papers")).toContainText("5");

  await rows.nth(2).click();
  await expect(rows.nth(2)).toHaveAttribute("aria-expanded", "true");
  const detail = window.getByTestId("paper-detail");
  await expect(detail).toContainText("Physics-informed neural networks");
  const gapBelowOpenRow = () =>
    window.evaluate<number>(
      `Math.abs(document.querySelector('[data-testid="paper-detail"]').getBoundingClientRect().top - document.querySelector('[data-testid="library-row"][aria-expanded="true"]').getBoundingClientRect().bottom)`,
    );
  expect(await gapBelowOpenRow()).toBeLessThanOrEqual(2);
  await window.screenshot({ path: test.info().outputPath("library-inline-detail.png") });

  await rows.nth(3).click();
  await expect(detail).toHaveCount(1);
  await expect(rows.nth(2)).toHaveAttribute("aria-expanded", "false");
  await expect(rows.nth(3)).toHaveAttribute("aria-expanded", "true");
  expect(await gapBelowOpenRow()).toBeLessThanOrEqual(2);
  await rows.nth(3).click();
  await expect(detail).toHaveCount(0);

  await rows.last().click();
  await expect(detail).toBeInViewport({ ratio: 0.95 });

  await window.getByTestId("library-search").fill("鉛");
  await expect(rows).toHaveCount(1);
  await window.getByTestId("library-search").fill("nothing like this");
  await expect(window.getByTestId("library-no-match")).toBeVisible();

  await window.getByTestId("nav-sync").click();
  await window.getByTestId("nav-library").click();
  await expect(window.getByTestId("library-search")).toHaveValue("nothing like this");
  await expect(window.getByTestId("library-no-match")).toBeVisible();
  await window.getByTestId("library-search").fill("");
  await expect(rows).toHaveCount(5);
  await expect(rows.last()).toHaveAttribute("aria-expanded", "true");
  await expect(detail).toHaveCount(1);

  await app.close();
});

test("sorts the sample library by column and remembers the sort", async () => {
  const userData = mkdtempSync(join(tmpdir(), "kowhai-e2e-sort-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userData}`] });
  const window = await app.firstWindow();
  await window.evaluate("location.hash = '#/library?sample'");
  const titles = window.getByTestId("library-rows").getByTestId("library-row-title");
  await expect(titles).toHaveCount(5);

  await expect(window.getByTestId("library-order")).toHaveText("，最近加入的在前");
  await expect(titles.first()).toHaveText("Uncertainty quantification for reduced-order reactor models");

  const year = window.getByTestId("library-sort-year");
  await year.click();
  await expect(year).toHaveAttribute("data-direction", "desc");
  await expect(titles.first()).toHaveText("Coupled CFD and system codes for lead-cooled fast reactors");
  await expect(window.getByTestId("library-order")).toHaveCount(0);

  await year.click();
  await expect(year).toHaveAttribute("data-direction", "asc");
  await expect(titles.first()).toHaveText("鉛鉍共晶冷卻劑的腐蝕與氧控制");

  await window.getByTestId("library-sort-author").click();
  await expect(window.getByTestId("library-sort-author")).toHaveAttribute("aria-pressed", "true");
  await expect(year).toHaveAttribute("data-direction", "none");
  await expect(titles.first()).toHaveText("Physics-informed neural networks for transient thermal-hydraulics");
  await window.screenshot({ path: test.info().outputPath("library-sorted.png") });

  await window.getByTestId("nav-sync").click();
  await window.getByTestId("nav-library").click();
  await window.evaluate("location.hash = '#/library?sample'");
  await expect(window.getByTestId("library-sort-author")).toHaveAttribute("data-direction", "asc");
  await expect(titles.first()).toHaveText("Physics-informed neural networks for transient thermal-hydraulics");

  await app.close();
});
