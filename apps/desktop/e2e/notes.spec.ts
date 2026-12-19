import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { wideWindow } from "./wide-window";

const twins = "Digital twins for pressurized water reactor cores";
const networks = "Physics-informed neural networks for coolant flow";
const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");

async function launch(userDataDir: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" },
  });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  return { app, window };
}

function row(window: Page, title: string) {
  return window.getByTestId("library-row").filter({ hasText: title });
}

test("a paper without a PDF has its note in the library, marked in the list and kept after a restart", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-notes-"));
  try {
    const first = await launch(userDataDir);
    await expect(first.window.getByTestId("nav-notes")).toHaveCount(0);
    await expect(row(first.window, twins)).toHaveCount(1);
    await expect(first.window.getByTestId("library-row-note")).toHaveCount(0);
    await row(first.window, twins).click();
    const note = first.window.getByTestId("paper-note");
    await expect(note.getByTestId("note-hint")).toBeVisible();
    await note.getByTestId("note-editor").click();
    await first.window.keyboard.type("Error bound looks tight. ");
    await note.getByTestId("note-tool-bold").click();
    await first.window.keyboard.type("Compare with our CFD run.");
    await expect(note.locator("strong")).toHaveText("Compare with our CFD run.");
    await expect(note.getByTestId("note-hint")).toHaveCount(0);
    await expect(row(first.window, twins).getByTestId("library-row-note")).toBeVisible();
    await expect(row(first.window, networks).getByTestId("library-row-note")).toHaveCount(0);
    await first.window.screenshot({ path: test.info().outputPath("note-in-library.png") });
    await first.app.close();

    const second = await launch(userDataDir);
    await expect(row(second.window, twins).getByTestId("library-row-note")).toBeVisible();
    await row(second.window, twins).click();
    const reopened = second.window.getByTestId("paper-note");
    await expect(reopened.getByTestId("note-editor")).toContainText("Error bound looks tight. Compare with our CFD run.");
    await expect(reopened.locator("strong")).toHaveText("Compare with our CFD run.");
    await row(second.window, networks).click();
    await expect(reopened.getByTestId("note-hint")).toBeVisible();
    await expect(reopened.getByTestId("note-editor")).not.toContainText("Error bound");
    await second.app.close();
  } finally {
    await rm(userDataDir, { recursive: true, force: true });
  }
});

test("a note written beside the PDF is the same note in the library", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-notes-reader-"));
  const { app, window } = await launch(userDataDir);
  try {
    await window.getByTestId("open-pdf").setInputFiles(paperFile());
    await window.getByTestId("reader-panel-note").click();
    const beside = window.getByTestId("reader-note");
    await beside.getByTestId("note-editor").click();
    await window.keyboard.type("Written while reading.");
    await window.getByTestId("reader-panel-marks").click();
    await expect(beside).toBeHidden();
    await window.getByTestId("reader-panel-note").click();
    await expect(beside.getByTestId("note-editor")).toHaveText("Written while reading.");
    await window.screenshot({ path: test.info().outputPath("note-in-reader.png") });

    await window.getByTestId("nav-library").click();
    await row(window, "eight-page-paper").click();
    const inLibrary = window.getByTestId("paper-note");
    await expect(inLibrary.getByTestId("note-editor")).toHaveText("Written while reading.");
    await inLibrary.getByTestId("note-editor").click();
    await window.keyboard.type("And later. ");
    await window.getByTestId("paper-read").click();
    await expect(beside.getByTestId("note-editor")).toContainText("And later. ");
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
