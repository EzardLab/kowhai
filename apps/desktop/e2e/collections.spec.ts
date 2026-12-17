import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";

const fixture = (name: string): string => resolve(test.info().project.testDir, `../../../packages/importer/test/fixtures/zotero/${name}`);

test("a Zotero RDF export puts the library's papers into its folders in the side bar", async () => {
  const app = await electron.launch({ args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-collections-e2e-"))}`] });
  const window = await app.firstWindow();
  const folder = (name: string) => window.getByTestId("nav-collection").filter({ hasText: name });

  await expect(window.getByTestId("nav-collections-empty")).toHaveText("還沒有資料夾");

  await window.getByTestId("nav-import").click();
  await window.getByTestId("import-file").setInputFiles(fixture("library.json"));
  await expect(window.getByTestId("import-summary")).toHaveText("新增 20 篇");

  await window.getByTestId("import-file").setInputFiles(fixture("library.rdf"));
  await expect(window.getByTestId("import-summary")).toHaveText("新增 0 篇，4 篇已在書庫，放進 4 個資料夾，1 筆無法讀取");
  await expect(window.getByTestId("import-folders").locator("li")).toHaveText([
    "Thermal hydraulics（1 篇）",
    "Machine learning（3 篇）",
    "Empty for now（0 篇）",
    "Thermal hydraulics / Thermal striping（1 篇）",
  ]);

  await expect(window.getByTestId("folder-column")).toHaveCount(0);
  await window.getByTestId("nav-library").click();
  const collections = window.getByTestId("nav-collection");
  await expect(collections).toHaveCount(3);
  await expect(collections.locator(".nav-item-label")).toHaveText(["Empty for now", "Machine learning", "Thermal hydraulics"]);

  await folder("Machine learning").click();
  await expect(window.getByTestId("library-screen")).toBeVisible();
  await expect(window.getByTestId("library-title")).toHaveText("Machine learning");
  await expect(window.getByTestId("library-rows").locator(":scope > *")).toHaveCount(3);
  await expect(folder("Machine learning")).toHaveAttribute("aria-current", "page");
  await expect(window.getByTestId("nav-all-papers")).not.toHaveAttribute("aria-current", "page");
  await expect(window.getByTestId("app-crumb")).toHaveText("書庫 / Machine learning");

  await window.getByRole("button", { name: "展開 Thermal hydraulics" }).click();
  await expect(collections).toHaveCount(4);
  await folder("Thermal striping").click();
  await expect(window.getByTestId("library-title")).toHaveText("Thermal hydraulics / Thermal striping");
  await expect(window.getByTestId("library-rows")).toContainText("Large eddy simulation of thermal striping in a sodium T-junction");
  await expect(window.getByTestId("library-rows").locator(":scope > *")).toHaveCount(1);
  await window.screenshot({ path: test.info().outputPath("collections.png") });

  await folder("Empty for now").click();
  await expect(window.getByTestId("collection-empty")).toBeVisible();

  await window.getByTestId("nav-all-papers").click();
  await expect(window.getByTestId("library-title")).toHaveText("全部論文");
  await expect(window.getByTestId("library-rows").locator(":scope > *")).toHaveCount(20);

  await app.close();
});
