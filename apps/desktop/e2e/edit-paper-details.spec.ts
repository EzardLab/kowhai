import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

const exportFile = (): string => resolve(test.info().project.testDir, "../../../packages/importer/test/fixtures/zotero/library.json");

test("a member edits a paper's details from the library, and the changed ones are marked", async () => {
  const userData = mkdtempSync(join(tmpdir(), "kowhai-edit-details-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userData}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-import").click();
  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 20 篇");

  await window.getByTestId("nav-library").click();
  await window.getByTestId("library-rows").getByRole("button", { name: /Deep learning/u }).click();
  const detail = window.getByTestId("paper-detail");
  await expect(detail.getByTestId("paper-detail-mark")).toHaveCount(0);

  await detail.getByTestId("paper-details-edit").click();
  const form = detail.getByTestId("paper-details-form");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("paper-details-field-title")).toHaveValue("Deep learning");
  await expect(form.getByTestId("paper-details-field-authors")).toHaveValue("LeCun, Yann; Bengio, Yoshua; Hinton, Geoffrey");
  await expect(form.getByTestId("paper-details-field-doi")).toHaveValue("10.1038/nature14539");

  await form.getByTestId("paper-details-field-year").fill("15 年");
  await form.getByTestId("paper-details-field-year").press("Enter");
  await expect(form.getByText("年份要是 1 到 9999 的整數")).toBeVisible();

  await form.getByTestId("paper-details-field-year").fill("2016");
  await form.getByTestId("paper-details-field-title").fill("Deep learning, reviewed");
  await form.getByTestId("paper-details-field-doi").fill("");
  await form.getByTestId("paper-details-field-title").press("Enter");
  await expect(form).toHaveCount(0);
  await expect(detail.getByTestId("paper-detail-title")).toContainText("Deep learning, reviewed");
  await expect(detail.getByTestId("paper-detail-source")).toContainText("2016");
  await expect(detail.getByTestId("paper-detail-doi")).toHaveCount(0);
  await expect(detail.getByTestId("paper-detail-cleared")).toHaveText("DOI已清空");
  await expect(detail.locator('[data-testid="paper-detail-mark"][data-detail="title"]')).toHaveCount(1);
  await expect(detail.locator('[data-testid="paper-detail-mark"][data-detail="year"]')).toHaveCount(1);
  await expect(detail.locator('[data-testid="paper-detail-mark"][data-detail="doi"]')).toHaveCount(1);
  await expect(detail.getByTestId("paper-detail-mark")).toHaveCount(3);

  await detail.locator('[data-testid="paper-detail-mark"][data-detail="title"]').hover();
  await expect(window.getByTestId("paper-detail-mark-tip")).toContainText(/^標題：.+ 在 \d{4}\/\d{2}\/\d{2} \d{2}:\d{2} 改過$/u);
  await window.screenshot({ path: test.info().outputPath("edit-details-marked.png") });

  await detail.getByTestId("paper-details-edit").click();
  await form.getByTestId("paper-details-field-venue").fill("Science");
  await form.getByTestId("paper-details-field-venue").press("Escape");
  await expect(form).toHaveCount(0);
  await expect(detail.getByTestId("paper-detail-source")).toContainText("Nature");
  await expect(detail.getByTestId("paper-detail-mark")).toHaveCount(3);

  const venueMark = detail.locator('[data-testid="paper-detail-mark"][data-detail="venue"]');
  await detail.getByTestId("paper-details-edit").click();
  await form.getByTestId("paper-details-field-venue").fill("Natur");
  await form.getByTestId("paper-details-field-venue").press("Enter");
  await expect(form).toHaveCount(0);
  await expect(venueMark).toHaveCount(1);
  await expect(detail.getByTestId("paper-detail-source")).toContainText("Natur");

  await detail.getByTestId("paper-details-edit").click();
  await form.getByTestId("paper-details-field-venue").fill("");
  await form.getByTestId("paper-details-field-venue").press("Enter");
  await expect(form).toHaveCount(0);
  await expect(venueMark).toHaveCount(0);
  await expect(detail.getByTestId("paper-detail-source")).toContainText("Nature");
  await expect(detail.getByTestId("paper-detail-cleared")).toHaveText("DOI已清空");
  await expect(detail.getByTestId("paper-detail-mark")).toHaveCount(3);

  await app.close();
});
