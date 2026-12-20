import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { dragFiles } from "./drop-files";
import { wideWindow } from "./wide-window";

const library = '[data-testid="library-screen"]';
const folderRow = '[data-testid="nav-collection-row"]';

test("adds PDFs dropped on the library under the title stored in them, skips other files, and files them in the folder they land on", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-drop-"))}`] });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await expect(window.getByTestId("library-screen")).toBeVisible();
  const pdf = { name: "sample-paper.pdf", type: "application/pdf", bytes: [...readFileSync(resolve(test.info().project.testDir, "fixtures/sample-paper.pdf"))] };
  const note = { name: "notes.txt", type: "text/plain", bytes: [104, 105] };

  await dragFiles(window, library, [pdf, note], ["dragenter", "dragover"]);
  await expect(window.getByTestId("pdf-drop-overlay")).toBeVisible();
  await expect(window.getByTestId("pdf-drop-overlay-text")).toHaveText("放開來把 PDF 加入書庫");
  await dragFiles(window, library, [pdf, note], ["drop"]);
  await expect(window.getByTestId("pdf-drop-overlay")).toHaveCount(0);
  await expect(window.getByTestId("pdf-drop-skipped")).toHaveText("略過 1 個不是 PDF 的檔案：notes.txt");
  await expect(window.getByTestId("pdf-drop-item")).toHaveAttribute("data-state", "added");
  await expect(window.getByTestId("pdf-drop-item")).toContainText("已加入「Kowhai sample paper」。前幾頁找不到 DOI 或 arXiv 編號，先用 PDF 檔內記的標題");
  await expect(window.getByTestId("pdf-drop-progress")).toHaveText("加入 1 篇");
  await expect(window.getByTestId("library-rows").locator("[data-paper-id]").filter({ hasText: "Kowhai sample paper" })).toHaveCount(1);
  await window.getByTestId("pdf-drop-close").click();
  await expect(window.getByTestId("pdf-drop-report")).toHaveCount(0);

  await window.getByTestId("nav-collection-new").click();
  await window.getByTestId("nav-collection-name").fill("To read");
  await window.getByTestId("nav-collection-name").press("Enter");
  await expect(window.getByTestId("nav-collection").filter({ hasText: "To read" })).toBeVisible();

  await dragFiles(window, folderRow, [pdf], ["dragenter", "dragover"]);
  await expect(window.getByTestId("pdf-drop-overlay-text")).toHaveText("放開來把 PDF 加入「To read」");
  await dragFiles(window, folderRow, [pdf], ["drop"]);
  await expect(window.getByTestId("pdf-drop-item")).toHaveAttribute("data-state", "repeated");
  await expect(window.getByTestId("pdf-drop-item")).toHaveText(/已在書庫：「Kowhai sample paper」，放進「To read」/u);
  await expect(window.getByTestId("pdf-drop-progress")).toHaveText("加入 0 篇，1 篇已在書庫");
  await expect(window.getByTestId("nav-collection").filter({ hasText: "To read" }).locator(".nav-item-detail")).toHaveText("1");

  await app.close();
});
