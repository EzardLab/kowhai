import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const exportFile = join(appDir, "../../packages/importer/test/fixtures/zotero/library.json");
const systemScrollbars = process.platform === "darwin";

function measure(element) {
  const style = globalThis.getComputedStyle(element);
  return {
    gutter: element.offsetWidth - element.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth),
    thumb: style.getPropertyValue("--scrollbar-rest").trim(),
    overflows: element.scrollHeight > element.clientHeight,
  };
}

const styled = ({ gutter, thumb, overflows }) => overflows && (systemScrollbars ? thumb === "" : gutter === 12 && thumb !== "");

export async function scrollbarsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-scrollbars-"));
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const shots = [];
    const bothThemes = async (name) => {
      for (const theme of ["light", "dark"]) {
        await window.evaluate((value) => {
          globalThis.document.documentElement.dataset["theme"] = value;
        }, theme);
        shots.push(await evidence.screenshot(window, `${name}-${theme}.png`));
      }
      await window.evaluate(() => {
        delete globalThis.document.documentElement.dataset["theme"];
      });
    };

    await window.getByTestId("nav-import").click();
    await window.getByTestId("import-file").setInputFiles(exportFile);
    await window.getByTestId("import-summary").filter({ hasText: "新增 20 篇" }).waitFor({ timeout: 15_000 });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 620));
    await window.getByTestId("nav-library").click();
    await window.getByTestId("library-rows").waitFor({ state: "visible", timeout: 15_000 });
    await window.waitForFunction(() => globalThis.innerHeight === 620);
    const list = window.locator(".library-list");
    const library = await list.evaluate(measure);
    await bothThemes("scrollbars-library");

    const box = await list.boundingBox();
    const x = box.x + box.width - 6;
    await window.mouse.move(x, box.y + 20);
    shots.push(await evidence.screenshot(window, "scrollbars-library-hover.png"));
    await window.mouse.down();
    await window.mouse.move(x, box.y + 120, { steps: 5 });
    shots.push(await evidence.screenshot(window, "scrollbars-library-drag.png"));
    await window.mouse.up();
    const dragged = await list.evaluate((element) => element.scrollTop);

    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(join(appDir, "e2e/fixtures/eight-page-paper.pdf"));
    const viewer = window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]');
    await viewer.locator(".textLayer span").first().waitFor({ state: "visible", timeout: 30_000 });
    const pdf = await viewer.locator("#viewerContainer").evaluate(measure);
    await bothThemes("scrollbars-pdf");

    return {
      checks: [
        { name: "the paper list has the Kowhai scrollbar (the system's on macOS)", pass: styled(library), actual: library },
        { name: "dragging the thumb scrolls the paper list", pass: systemScrollbars || dragged > 0, actual: dragged },
        { name: "the PDF has the same scrollbar", pass: styled(pdf), actual: pdf },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
