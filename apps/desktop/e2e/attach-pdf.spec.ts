import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

const exportFile = (): string => resolve(test.info().project.testDir, "../../../packages/importer/test/fixtures/zotero/library.json");
const samplePdf = (): string => resolve(test.info().project.testDir, "fixtures/sample-paper.pdf");

function storedPdfs(folder: string): number {
  return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /^[0-9a-f]{64}\.pdf$/u.test(entry.name)).length;
}

test("a paper without a PDF gets the chosen file from its details, even one with no DOI, and it opens", async () => {
  const userData = mkdtempSync(join(tmpdir(), "kowhai-attach-pdf-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userData}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  const rows = () => window.getByTestId("library-rows");
  await window.getByTestId("nav-import").click();
  await window.getByTestId("import-file").setInputFiles(exportFile());
  await expect(window.getByTestId("import-summary")).toHaveText("新增 20 篇");

  await window.getByTestId("nav-library").click();
  await expect(window.getByTestId("library-summary")).toHaveText("20 篇，0 篇有 PDF");
  await rows().getByRole("button", { name: /Deep learning/u }).click();
  await expect(window.getByTestId("paper-pdf")).toHaveText("僅書目，沒有 PDF");
  await expect(window.getByTestId("paper-attach-pdf")).toBeVisible();
  await window.screenshot({ path: test.info().outputPath("attach-pdf-before.png") });

  await window.getByTestId("paper-attach-pdf-file").setInputFiles(samplePdf());
  await expect(window.getByTestId("paper-attach-pdf-report")).toHaveText("已加入「sample-paper.pdf」，可以開始閱讀。");
  await expect(window.getByTestId("paper-pdf")).toHaveText("有 PDF");
  await expect(window.getByTestId("paper-attach-pdf")).toHaveCount(0);
  await expect(window.getByTestId("library-summary")).toHaveText("20 篇，1 篇有 PDF");
  expect(storedPdfs(userData)).toBe(1);
  await window.screenshot({ path: test.info().outputPath("attach-pdf-attached.png") });

  await rows().getByRole("button", { name: /Attention Is All You Need/u }).click();
  await window.getByTestId("paper-attach-pdf-file").setInputFiles(samplePdf());
  await expect(window.getByTestId("paper-attach-pdf-report")).toHaveText("沒有加入：這個 PDF 已經是「Deep learning」的，沒有再放一次");
  await expect(window.getByTestId("paper-pdf")).toHaveText("僅書目，沒有 PDF");

  await rows().getByRole("button", { name: /Deep learning/u }).click();
  await window.getByTestId("paper-read").click();
  await expect(window.getByTestId("open-pdf-name")).toHaveText("Deep learning.pdf");
  await expect(window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });
  await expect(window.getByTestId("reader-error")).toHaveCount(0);
  await window.screenshot({ path: test.info().outputPath("attach-pdf-reader.png") });

  await app.close();
});
