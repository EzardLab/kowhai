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

async function isShown(window, column) {
  return window.locator(`[data-column="${column}"]`).isVisible();
}

async function chooseColumn(window, column) {
  await window.locator(`[data-testid="library-columns-menu-item"][data-item="${column}"]`).click();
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

    await current.window.locator('[data-column="year"]').click({ button: "right" });
    const menuOnRightClick = await current.window.getByTestId("library-columns-menu").isVisible();
    await chooseColumn(current.window, "venue");
    const venueHidden = !(await isShown(current.window, "venue"));
    const rowVenueHidden = !(await current.window.getByTestId("library-row").first().locator(".library-cell-venue").isVisible());
    const titleWithoutVenue = Math.round((await current.window.locator('[data-column="title"]').boundingBox()).width);
    await current.window.getByTestId("library-choose-columns").click();
    await chooseColumn(current.window, "pdf");
    const pdfHidden = !(await isShown(current.window, "pdf")) && !(await current.window.getByTestId("library-row-pdf").first().isVisible());
    shots.push(await evidence.screenshot(current.window, "library-columns-hidden.png"));
    await current.app.close();

    current = await launch(userDataDir);
    const hiddenKept = !(await isShown(current.window, "venue")) && !(await isShown(current.window, "pdf"));
    await current.window.getByTestId("library-choose-columns").click();
    await chooseColumn(current.window, "venue");
    await current.window.getByTestId("library-choose-columns").click();
    await chooseColumn(current.window, "pdf");
    const shownAgain = (await isShown(current.window, "venue")) && (await isShown(current.window, "pdf"));

    return {
      checks: [
        { name: "dragging the border left of PDF 100 px left widens PDF and narrows the title", pass: wider.pdf === before.pdf + 100 && wider.title === before.title - 100, actual: { before, wider } },
        { name: "dragging the border between PDF and author moves 80 px from PDF to author", pass: traded.author === wider.author + 80 && traded.pdf === wider.pdf - 80 && traded.title === wider.title, actual: { wider, traded } },
        { name: "dragging a border does not sort the list", pass: sorted === "none", actual: sorted },
        { name: "the widths are kept after a restart", pass: JSON.stringify(kept) === JSON.stringify(traded), actual: { traded, kept } },
        { name: "a double click on a border brings the default widths back", pass: JSON.stringify(reset) === JSON.stringify(before), actual: { before, reset } },
        { name: "a right click on the column heads opens the column menu", pass: menuOnRightClick, actual: menuOnRightClick },
        { name: "unticking 期刊 hides its head and cells and gives the title the room", pass: venueHidden && rowVenueHidden && titleWithoutVenue > reset.title, actual: { venueHidden, rowVenueHidden, titleWithoutVenue, titleBefore: reset.title } },
        { name: "the column button hides PDF the same way", pass: pdfHidden, actual: pdfHidden },
        { name: "the hidden columns stay hidden after a restart", pass: hiddenKept, actual: hiddenKept },
        { name: "ticking them again shows them", pass: shownAgain, actual: shownAgain },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
