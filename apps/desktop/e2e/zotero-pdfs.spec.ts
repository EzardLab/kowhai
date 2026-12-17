import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { paperTitle, writeZoteroExport } from "./zotero-export";
import { wideWindow } from "./wide-window";

function storedPdfs(folder: string): number {
  return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /^[0-9a-f]{64}\.pdf$/u.test(entry.name)).length;
}

test("a Zotero export with files brings 320 papers, their folders and their PDFs, and the PDFs open", async () => {
  test.setTimeout(180_000);
  const userData = mkdtempSync(join(tmpdir(), "kowhai-zotero-pdfs-e2e-"));
  const rdf = writeZoteroExport(mkdtempSync(join(tmpdir(), "kowhai-zotero-export-")), {
    papers: 320,
    missing: new Set([5, 50, 150, 300]),
    twoPdfs: new Set([7, 50]),
    snapshots: new Set([1, 2, 3]),
    topFolders: 10,
    subfoldersEach: 2,
  });

  const app = await electron.launch({ args: [".", `--user-data-dir=${userData}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-import").click();
  await window.getByTestId("import-file").setInputFiles(rdf);
  await expect(window.getByTestId("import-summary")).toHaveText("新增 320 篇，放進 30 個資料夾，帶進 317 個 PDF，3 筆無法讀取", { timeout: 60_000 });
  const problems = window.getByTestId("import-problems").locator("li");
  await expect(problems).toHaveCount(3);
  await expect(problems.first()).toContainText(paperTitle(5));
  await expect(problems.first()).toContainText("匯出資料夾裡找不到它的 PDF");
  await window.screenshot({ path: test.info().outputPath("zotero-pdfs-import.png") });
  expect(storedPdfs(userData)).toBe(317);

  await window.getByTestId("import-file").setInputFiles(rdf);
  await expect(window.getByTestId("import-summary")).toHaveText("新增 0 篇，320 篇已在書庫，放進 30 個資料夾，3 筆無法讀取", { timeout: 60_000 });
  expect(storedPdfs(userData)).toBe(317);

  const viewer = () => window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');
  await window.getByTestId("nav-library").click();
  await expect(window.getByTestId("library-summary")).toHaveText("320 篇，317 篇有 PDF");
  await expect(window.locator('[data-testid="library-row-pdf"][data-pdf="true"]')).toHaveCount(317);
  await expect(window.locator('[data-testid="library-row-pdf"][data-pdf="false"]')).toHaveText(["僅書目", "僅書目", "僅書目"]);
  await window.getByTestId("library-sort-pdf").click();
  await expect(window.getByTestId("library-row-pdf").first()).toHaveAttribute("data-pdf", "true");
  await window.getByTestId("library-sort-pdf").click();
  await expect(window.getByTestId("library-row-pdf").first()).toHaveAttribute("data-pdf", "false");
  await window.getByTestId("library-row").first().click();
  await expect(window.getByTestId("paper-pdf")).toHaveText("僅書目，沒有 PDF");
  await window.screenshot({ path: test.info().outputPath("library-pdf-marks.png") });
  await window.getByRole("button", { name: new RegExp(paperTitle(1), "u") }).click();
  await expect(window.getByTestId("paper-pdf")).toHaveText("有 PDF");
  await window.getByTestId("paper-read").click();
  await expect(window.getByTestId("reader-frame")).toBeVisible();
  await expect(viewer().locator(".textLayer span", { hasText: paperTitle(1) }).first()).toBeVisible({ timeout: 30_000 });
  await expect(window.getByTestId("reader-error")).toHaveCount(0);
  await window.screenshot({ path: test.info().outputPath("zotero-pdfs-reader.png") });

  await window.getByTestId("nav-library").click();
  await window.getByRole("button", { name: new RegExp(paperTitle(50), "u") }).click();
  await window.getByTestId("paper-read").click();
  await expect(viewer().locator(".textLayer span", { hasText: "Supplement 50" }).first()).toBeVisible({ timeout: 30_000 });

  await app.close();
});
