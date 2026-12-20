import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";
import { citedPaper, writeCitationLibrary } from "./seed-citations";
import { wideWindow } from "./wide-window";

function clipboardText(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ clipboard }) => clipboard.readText());
}

test("a paper's citation, a highlight with its page and the paper's note leave Kowhai", async () => {
  test.setTimeout(120_000);
  const paperFile = join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-citations-"));
  const exportDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-citations-export-"));
  writeCitationLibrary(join(userDataDir, "library.kowhai"), await readFile(paperFile));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env: { ...process.env, KOWHAI_NOTE_EXPORT_FOLDER: exportDir } });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-library").click();
    const row = window.getByTestId("library-row").filter({ hasText: citedPaper.title });
    await row.click();

    await window.getByTestId("paper-copy-apa").click();
    await expect(window.getByTestId("citation-message")).toHaveText("已複製 APA 引用");
    await expect.poll(() => clipboardText(app)).toBe(citedPaper.apa);
    await window.screenshot({ path: test.info().outputPath("copy-apa.png") });

    await row.click({ button: "right" });
    await window.getByTestId("paper-menu").getByTestId("paper-menu-item").filter({ hasText: "複製 BibTeX" }).click();
    await expect(window.getByTestId("paper-folder-message")).toHaveText("已複製 BibTeX");
    await expect.poll(() => clipboardText(app)).toMatch(/^@article\{lovelace2021/);
    expect(await clipboardText(app)).toContain("doi = {10.1234/engines.2021.6}");

    await window.getByTestId("paper-export-note").click();
    await expect(window.getByTestId("citation-message")).toHaveText(`已把筆記存成 ${citedPaper.title}.md`);
    const markdown = await readFile(join(exportDir, `${citedPaper.title}.md`), "utf8");
    expect(markdown).toContain(`# ${citedPaper.title}`);
    expect(markdown).toContain(citedPaper.apa);
    expect(markdown).toContain(citedPaper.note);
    expect(markdown).toContain("> Quote this line from the sixth page.\n>\n> (Lovelace & Babbage, 2021, p. 6)");
    expect(markdown).toContain(`- ${citedPaper.claim}（第 6 頁）`);

    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    const card = window.getByTestId("annotation-event").first();
    await expect(card).toHaveAttribute("data-page", "6", { timeout: 30_000 });
    await card.getByTestId("annotation-copy-citation").click();
    await expect(window.getByTestId("annotation-copy-message")).toHaveText("已複製引文和出處");
    await expect.poll(() => clipboardText(app)).toBe(citedPaper.quote);
    await window.screenshot({ path: test.info().outputPath("copy-quote.png") });
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(exportDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
