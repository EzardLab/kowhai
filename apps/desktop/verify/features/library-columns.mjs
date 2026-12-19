import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function launch(userDataDir) {
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.evaluate("location.hash = '#/library?sample'");
  await window.getByTestId("library-row").first().waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function columnWidths(window) {
  const widths = {};
  for (const column of ["title", "pdf", "author", "year", "venue"]) {
    widths[column] = Math.round((await window.locator(`[data-column="${column}"]`).boundingBox()).width);
  }
  return widths;
}

async function drag(window, testId, by) {
  const box = await window.getByTestId(testId).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.mouse.move(x + by, y, { steps: 5 });
  await window.mouse.up();
}

export async function libraryColumnsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-columns-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    const before = await columnWidths(current.window);
    shots.push(await evidence.screenshot(current.window, "library-columns-before.png"));
    await drag(current.window, "library-resize-pdf", -100);
    const wider = await columnWidths(current.window);
    await drag(current.window, "library-resize-author", -80);
    const traded = await columnWidths(current.window);
    const sorted = await current.window.getByTestId("library-sort-author").getAttribute("data-direction");
    shots.push(await evidence.screenshot(current.window, "library-columns-after.png"));
    await current.app.close();

    current = await launch(userDataDir);
    const kept = await columnWidths(current.window);
    await current.window.getByTestId("library-resize-author").dblclick();
    const reset = await columnWidths(current.window);

    return {
      checks: [
        { name: "dragging the border left of PDF 100 px left widens PDF and narrows the title", pass: wider.pdf === before.pdf + 100 && wider.title === before.title - 100, actual: { before, wider } },
        { name: "dragging the border between PDF and author moves 80 px from PDF to author", pass: traded.author === wider.author + 80 && traded.pdf === wider.pdf - 80 && traded.title === wider.title, actual: { wider, traded } },
        { name: "dragging a border does not sort the list", pass: sorted === "none", actual: sorted },
        { name: "the widths are kept after a restart", pass: JSON.stringify(kept) === JSON.stringify(traded), actual: { traded, kept } },
        { name: "a double click on a border brings the default widths back", pass: JSON.stringify(reset) === JSON.stringify(before), actual: { before, reset } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
