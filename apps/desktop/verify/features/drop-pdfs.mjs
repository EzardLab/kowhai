import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/sample-paper.pdf");
const library = '[data-testid="library-screen"]';
const folderRow = '[data-testid="nav-collection-row"]';

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function launch(userDataDir) {
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  await waitFor(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900));
  await waitFor(async () => (await window.evaluate(() => globalThis.innerWidth)) === 1440);
  return { app, window };
}

async function dragFiles(window, selector, files, events) {
  await window.evaluate(
    ({ selector: where, files: dropped, events: kinds }) => {
      const target = globalThis.document.querySelector(where);
      if (target === null) {
        throw new Error(`Nothing matches ${where}`);
      }
      const transfer = new globalThis.DataTransfer();
      for (const file of dropped) {
        transfer.items.add(new globalThis.File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
      }
      for (const type of kinds) {
        target.dispatchEvent(new globalThis.DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
      }
    },
    { selector, files, events },
  );
}

const text = (window, testId) => window.getByTestId(testId).first().textContent({ timeout: 2_000 }).catch(() => null);

export async function dropPdfsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-drop-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    const { window } = current;
    await window.getByTestId("library-screen").waitFor({ state: "visible", timeout: 10_000 });
    const pdf = { name: "sample-paper.pdf", type: "application/pdf", bytes: [...(await readFile(paperFile))] };
    const note = { name: "notes.txt", type: "text/plain", bytes: [104, 105] };

    await dragFiles(window, library, [pdf, note], ["dragenter", "dragover"]);
    const overlayShown = await waitFor(() => window.getByTestId("pdf-drop-overlay").isVisible());
    const overlayText = await text(window, "pdf-drop-overlay-text");
    shots.push(await evidence.screenshot(window, "drop-pdfs-overlay.png"));
    await dragFiles(window, library, [pdf, note], ["drop"]);
    const finished = await waitFor(async () => (await window.getByTestId("pdf-drop-report").getAttribute("data-running")) === "false");
    const overlayGone = (await window.getByTestId("pdf-drop-overlay").count()) === 0;
    const firstState = await window.getByTestId("pdf-drop-item").first().getAttribute("data-state");
    const firstDetail = await text(window, "pdf-drop-item");
    const skipped = await text(window, "pdf-drop-skipped");
    const listed = await waitFor(async () => (await window.getByTestId("library-rows").locator("[data-paper-id]").filter({ hasText: "Kowhai sample paper" }).count()) === 1);
    shots.push(await evidence.screenshot(window, "drop-pdfs-added.png"));
    await window.getByTestId("pdf-drop-close").click();

    await window.getByTestId("nav-collection-new").click();
    await window.getByTestId("nav-collection-name").fill("To read");
    await window.getByTestId("nav-collection-name").press("Enter");
    await window.getByTestId("nav-collection").filter({ hasText: "To read" }).waitFor({ timeout: 5_000 });
    await dragFiles(window, folderRow, [pdf], ["dragenter", "dragover"]);
    const folderOverlay = await text(window, "pdf-drop-overlay-text");
    shots.push(await evidence.screenshot(window, "drop-pdfs-folder-overlay.png"));
    await dragFiles(window, folderRow, [pdf], ["drop"]);
    await waitFor(async () => (await window.getByTestId("pdf-drop-report").getAttribute("data-running")) === "false");
    const secondState = await window.getByTestId("pdf-drop-item").first().getAttribute("data-state");
    const secondDetail = await text(window, "pdf-drop-item");
    const filed = await waitFor(
      async () => (await window.getByTestId("nav-collection").filter({ hasText: "To read" }).locator(".nav-item-detail").textContent()) === "1",
    );
    shots.push(await evidence.screenshot(window, "drop-pdfs-folder.png"));

    return {
      checks: [
        { name: "dragging files over the library shows the drop overlay", pass: overlayShown && overlayText === "放開來把 PDF 加入書庫", actual: overlayText },
        {
          name: "dropping a PDF without a DOI adds it under the title stored in the PDF and lists it in the library",
          pass: finished && overlayGone && firstState === "added" && firstDetail?.includes("已加入「Kowhai sample paper」。前幾頁找不到 DOI 或 arXiv 編號，先用 PDF 檔內記的標題") === true && listed,
          actual: { firstState, firstDetail, listed },
        },
        { name: "a dropped file that is not a PDF is skipped with a short message", pass: skipped === "略過 1 個不是 PDF 的檔案：notes.txt", actual: skipped },
        { name: "dragging over a folder names it in the overlay", pass: folderOverlay === "放開來把 PDF 加入「To read」", actual: folderOverlay },
        {
          name: "dropping the same PDF on a folder reports it already in the library and puts it in the folder",
          pass: secondState === "repeated" && secondDetail?.includes("放進「To read」") === true && filed,
          actual: { secondState, secondDetail, filed },
        },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
