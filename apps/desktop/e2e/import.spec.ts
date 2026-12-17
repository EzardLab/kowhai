import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";

const exportFile = (): string => resolve(test.info().project.testDir, "../../../packages/importer/test/fixtures/zotero/library.json");

test("imports a Zotero export once and reports the repeats the second time", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-import-e2e-"))}`] });
  const window = await app.firstWindow();

  await window.getByTestId("nav-import").click();
  await expect(window.getByTestId("import-screen")).toBeVisible();
  await expect(window.getByTestId("app-crumb")).toHaveText("匯入");

  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 20 篇");
  await expect(window.getByTestId("import-added").locator("li")).toHaveCount(20);
  await expect(window.getByTestId("import-added")).toContainText("Deep learning");
  await window.getByTestId("import-open-library").click();
  await expect(window.getByTestId("library-screen")).toBeVisible();
  await window.getByTestId("nav-import").click();

  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 0 篇，20 篇已在書庫");

  await window.getByTestId("import-identifiers").fill("no identifier here");
  await window.getByTestId("import-lookup").click();
  await expect(window.getByTestId("import-problems")).toContainText("找不到 DOI 或 arXiv 編號");
  await expect(window.getByTestId("import-error")).toHaveCount(0);

  await window.getByTestId("import-pdf").setInputFiles(resolve(test.info().project.testDir, "fixtures/sample-paper.pdf"));
  await expect(window.getByTestId("import-problems")).toContainText("sample-paper.pdf：前 2 頁找不到 DOI 或 arXiv 編號，請在下方貼上它的 DOI");
  await expect(window.getByTestId("import-error")).toHaveCount(0);

  await app.close();
});
