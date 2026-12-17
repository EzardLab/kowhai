import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

async function launch(userDataDir: string): Promise<{ app: ElectronApplication; window: Page }> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" },
  });
  const window = await app.firstWindow();
  await window.getByTestId("nav-notes").click();
  await expect(window.getByTestId("notes-screen")).toHaveAttribute("data-state", "ready");
  return { app, window };
}

test("writes a note with a quoted highlight and keeps it after a restart", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-notes-"));
  try {
    const first = await launch(userDataDir);
    const papers = first.window.getByTestId("notes-paper");
    await expect(papers).toHaveCount(2);
    await expect(first.window.getByTestId("notes-pick")).toBeVisible();
    await papers.first().click();
    await expect(first.window.getByTestId("note-paper-title")).toHaveText("Digital twins for pressurized water reactor cores");

    const editor = first.window.getByTestId("note-editor");
    await editor.click();
    await first.window.keyboard.type("Error bound looks tight. ");
    await first.window.getByTestId("note-tool-bold").click();
    await first.window.keyboard.type("Compare with our CFD run.");
    await first.window.getByTestId("note-quote-annotation").first().click();
    await expect(editor.locator("strong")).toHaveText("Compare with our CFD run.");
    const quote = editor.getByTestId("note-quote");
    await expect(quote.getByTestId("note-quote-text")).toHaveText("the twin tracks the core power distribution within 1.5 percent");
    await expect(quote).toHaveAttribute("data-page-label", "第 2 頁");
    await expect(quote.getByTestId("note-quote-jump")).toHaveText("第 2 頁 · 回到原文");
    await first.window.screenshot({ path: test.info().outputPath("notes.png") });
    await first.app.close();

    const second = await launch(userDataDir);
    await second.window.getByTestId("notes-paper").first().click();
    const reopened = second.window.getByTestId("note-editor");
    await expect(reopened).toContainText("Error bound looks tight. Compare with our CFD run.");
    await expect(reopened.getByTestId("note-quote")).toHaveAttribute("data-annotation-id", /.+/);
    await expect(reopened.locator("strong")).toHaveText("Compare with our CFD run.");
    await second.window.getByTestId("notes-paper").nth(1).click();
    await expect(second.window.getByTestId("note-editor")).not.toContainText("Error bound");
    await second.app.close();
  } finally {
    await rm(userDataDir, { recursive: true, force: true });
  }
});
