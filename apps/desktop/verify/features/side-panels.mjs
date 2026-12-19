import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function launch(userDataDir) {
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("folder-column").waitFor({ state: "visible", timeout: 15_000 });
    return { app, window };
  } catch (error) {
    await app.close().catch(() => app.process().kill());
    throw error;
  }
}

async function panelWidth(window, id) {
  return Math.round((await window.getByTestId(`panel-resize-${id}`).locator("xpath=..").boundingBox()).width);
}

async function drag(window, id, by) {
  const before = await panelWidth(window, id);
  const box = await window.getByTestId(`panel-resize-${id}`).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.mouse.move(x + by, y, { steps: 5 });
  await window.mouse.up();
  return { before, after: await panelWidth(window, id) };
}

const grew = ({ before, after }, by) => Math.abs(after - before - by) <= 1;

export async function sidePanelsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-panels-"));
  const shots = [];
  let current;
  try {
    await copyFile(join(appDir, "e2e/fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));
    current = await launch(userDataDir);
    const { window } = current;
    const folders = await drag(window, "folders", 80);
    await window.getByTestId("agent-panel-toggle").click();
    const agent = await drag(window, "agent", 100);
    shots.push(await evidence.screenshot(window, "side-panels-library.png"));
    await window.getByTestId("agent-panel-toggle").click();

    await window.getByTestId("nav-notes").click();
    await window.getByTestId("notes-paper").first().click();
    await window.getByTestId("note-editor").waitFor({ state: "visible", timeout: 15_000 });
    const notesPapers = await drag(window, "notes-papers", 40);
    const notesQuotes = await drag(window, "notes-quotes", -60);
    shots.push(await evidence.screenshot(window, "side-panels-notes.png"));

    await window.getByTestId("nav-review").click();
    await window.getByTestId("review-quote").waitFor({ state: "visible", timeout: 15_000 });
    const review = await drag(window, "review-quote", -100);
    shots.push(await evidence.screenshot(window, "side-panels-review.png"));

    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(join(appDir, "e2e/fixtures/eight-page-paper.pdf"));
    const viewer = window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');
    await viewer.locator(".textLayer span").first().waitFor({ state: "visible", timeout: 30_000 });
    const reader = await drag(window, "reader-annotations", -120);
    const readerBack = await drag(window, "reader-annotations", 40);
    shots.push(await evidence.screenshot(window, "side-panels-reader.png"));
    await window.getByTestId("nav-library").click();
    await window.getByTestId("folder-column").waitFor({ state: "visible", timeout: 15_000 });
    await current.app.close();

    current = await launch(userDataDir);
    const kept = await panelWidth(current.window, "folders");
    await current.window.getByTestId("panel-resize-folders").dblclick();
    const reset = await panelWidth(current.window, "folders");

    return {
      checks: [
        { name: "the 資料夾 column gets 80 px wider", pass: grew(folders, 80), actual: folders },
        { name: "the AI 對話 panel gets 100 px narrower", pass: grew(agent, -100), actual: agent },
        { name: "the notes paper list gets 40 px wider", pass: grew(notesPapers, 40), actual: notesPapers },
        { name: "the notes quote panel gets 60 px wider", pass: grew(notesQuotes, 60), actual: notesQuotes },
        { name: "the review quote panel gets 100 px wider", pass: grew(review, 100), actual: review },
        { name: "the reader's 標註 panel gets wider over the PDF and narrower again", pass: grew(reader, 120) && grew(readerBack, -40), actual: { reader, readerBack } },
        { name: "the width is kept after a restart", pass: kept === folders.after, actual: { folders, kept } },
        { name: "a double click brings the default width back", pass: reset === folders.before, actual: { folders, reset } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
