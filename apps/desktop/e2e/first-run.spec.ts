import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";

const launch = () => electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-e2e-first-run-"))}`] });

test("the empty library offers three ways in, each going to its flow", async () => {
  const app = await launch();
  const window = await app.firstWindow();

  const start = window.getByTestId("library-empty");
  await expect(start).toBeVisible();
  await expect(start.getByRole("button")).toHaveText([/匯入 Zotero/, /開啟 PDF/, /用 DOI 或 arXiv 加入/]);
  await expect(window.getByTestId("first-run-ai")).toContainText("待確認");
  await window.screenshot({ path: test.info().outputPath("first-run.png") });

  await window.getByTestId("first-run-identifier").click();
  await expect(window.getByTestId("import-screen")).toBeVisible();
  await expect(window.getByTestId("import-identifiers")).toBeFocused();

  await window.getByTestId("nav-library").click();
  await window.getByTestId("first-run-zotero").click();
  await expect(window.getByTestId("import-screen")).toBeVisible();
  await expect(window.getByTestId("import-file")).toBeFocused();

  await window.getByTestId("nav-library").click();
  const chooser = window.waitForEvent("filechooser");
  await window.getByTestId("first-run-open-pdf").click();
  await chooser;

  await app.close();
});

test("? and the rail's help button open the shortcut sheet, but not while typing", async () => {
  const app = await launch();
  const window = await app.firstWindow();
  await expect(window.getByTestId("library-screen")).toBeVisible();

  await window.locator("body").press("?");
  const sheet = window.getByTestId("shortcut-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("shortcut-next-tab")).toContainText("Ctrl+Tab");
  await expect(sheet.getByTestId("shortcut-close-tab")).toContainText(/Ctrl\+W|⌘W/);
  await expect(sheet.getByTestId("shortcut-reading-mode")).toContainText(/Ctrl\+Shift\+F|⌘⇧F/);
  await expect(sheet.getByTestId("shortcut-drag-handle")).toBeVisible();
  await window.screenshot({ path: test.info().outputPath("shortcut-sheet.png") });
  await window.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  await window.getByTestId("nav-shortcuts").click();
  await expect(sheet).toBeVisible();
  await window.getByTestId("shortcut-sheet-close").click();
  await expect(sheet).toHaveCount(0);

  await window.getByTestId("first-run-identifier").click();
  await window.getByTestId("import-identifiers").press("?");
  await expect(window.getByTestId("import-identifiers")).toHaveValue("?");
  await expect(sheet).toHaveCount(0);

  await app.close();
});
