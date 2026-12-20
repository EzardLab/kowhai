import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { selectedMarkText } from "../zotero-marks.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";
const neverWritten = "Words this paper never had.";

async function pdfBytes() {
  return [...(await readFile(paperFile))];
}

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
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function openPaper(window) {
  await window.getByTestId("open-pdf").setInputFiles(paperFile);
  await window.getByTestId("open-pdf-name").waitFor({ state: "visible", timeout: 15_000 });
}

async function storeLostHighlights(window, sha256) {
  return window.evaluate(
    async ({ hash, bytes, line, missing }) => {
      const paper = await globalThis.kowhai.reader.openPaper({ sha256: hash, fileName: "eight-page-paper.pdf", content: new Uint8Array(bytes) });
      await globalThis.kowhai.reader.addAnnotation({
        paperId: paper.paperId,
        draft: {
          kind: "highlight",
          page: 2,
          rects: [[72, 700, 300, 712]],
          quote: { exact: line, prefix: "Sixth page ", suffix: " The note jumps back here." },
          color: "#ffd400",
          comment: "",
        },
      });
      await globalThis.kowhai.reader.addAnnotation({
        paperId: paper.paperId,
        draft: { kind: "highlight", page: 0, rects: [[72, 700, 300, 712]], quote: { exact: missing, prefix: "", suffix: "" }, color: "#ff6666", comment: "" },
      });
      return paper.paperId;
    },
    { hash: sha256, bytes: await pdfBytes(), line: lineOnPageSix, missing: neverWritten },
  );
}

async function storedRects(window, sha256) {
  return window.evaluate(
    async ({ hash, bytes, line }) => {
      const paper = await globalThis.kowhai.reader.openPaper({ sha256: hash, fileName: "eight-page-paper.pdf", content: new Uint8Array(bytes) });
      const found = paper.annotations.find((annotation) => annotation.quote?.exact === line);
      return found === undefined ? null : { page: found.page, rects: found.rects };
    },
    { hash: sha256, bytes: await pdfBytes(), line: lineOnPageSix },
  );
}

function lineBox(window, pageIndex, text) {
  const frame = window.frames().find((each) => each.url().includes("viewer.html"));
  if (frame === undefined) {
    return null;
  }
  return frame.evaluate(
    async ({ index, wanted }) => {
      const pdf = globalThis.PDFViewerApplication?.pdfDocument;
      if (pdf === undefined || pdf === null) {
        return null;
      }
      const page = await pdf.getPage(index + 1);
      const content = await page.getTextContent();
      const item = content.items.find((each) => typeof each.str === "string" && each.str.includes(wanted));
      return item === undefined ? null : { x: item.transform[4], baseline: item.transform[5], width: item.width, height: item.height };
    },
    { index: pageIndex, wanted: text },
  );
}

function linesUp(rects, box) {
  const [rect] = rects ?? [];
  if (rect === undefined || box === null || rects.length !== 1) {
    return false;
  }
  const [x1, y1, x2, y2] = rect;
  return Math.abs(x1 - box.x) < 1 && Math.abs(x2 - (box.x + box.width)) < 2 && y1 < box.baseline && y2 > box.baseline + box.height / 2;
}

async function lineOnScreen(window, text) {
  const line = window
    .frameLocator('[data-testid="reader-frame"]')
    .frameLocator('iframe[src*="viewer.html"]')
    .locator('.page[data-page-number="6"] .textLayer span', { hasText: text })
    .first();
  if ((await line.count()) === 0) {
    return false;
  }
  return line.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView;
    return view !== null && box.bottom > 0 && box.top < view.innerHeight && box.right > 0 && box.left < view.innerWidth;
  });
}

export async function relocateAnnotationFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-relocate-"));
  const sha256 = createHash("sha256").update(await readFile(paperFile)).digest("hex");
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    await openPaper(current.window);
    await storeLostHighlights(current.window, sha256);
    await openPaper(current.window);
    const events = current.window.getByTestId("annotation-event");
    const moving = events.filter({ hasText: lineOnPageSix });
    const missing = events.filter({ hasText: neverWritten });
    const bothMarked = await waitFor(
      async () => (await moving.getAttribute("data-relocate")) === "yes" && (await missing.getAttribute("data-relocate")) === "yes",
      30_000,
    );
    shots.push(await evidence.screenshot(current.window, "relocate-marked.png"));

    await moving.getByTestId("annotation-relocate").click();
    const moved = await waitFor(async () => (await moving.getAttribute("data-page")) === "6" && (await moving.getAttribute("data-relocate")) === "no");
    const selected = await waitFor(async () => (await selectedMarkText(current.window)).includes(lineOnPageSix));
    const onScreen = await waitFor(() => lineOnScreen(current.window, lineOnPageSix), 30_000);
    const place = await storedRects(current.window, sha256);
    const box = await lineBox(current.window, 5, lineOnPageSix);
    shots.push(await evidence.screenshot(current.window, "relocate-moved.png"));

    await missing.getByTestId("annotation-relocate").click();
    const notFound = await waitFor(async () => (await missing.getAttribute("data-relocate")) === "missing");
    const notFoundText = await missing.textContent();
    const offersRelocate = await missing.getByTestId("annotation-relocate").count();
    const errors = await current.window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(current.window, "relocate-not-found.png"));
    await current.app.close();

    current = await launch(userDataDir);
    const kept = current.window.getByTestId("annotation-event").filter({ hasText: lineOnPageSix });
    const keptOnSix = await waitFor(async () => (await kept.getAttribute("data-page")) === "6", 30_000);
    const keptPlace = await storedRects(current.window, sha256);
    shots.push(await evidence.screenshot(current.window, "relocate-reopened.png"));

    return {
      checks: [
        { name: "both stored highlights are marked 需重新定位 when the paper opens", pass: bothMarked },
        { name: "重新定位 moves the first one to 第 6 頁 and selects it in zotero/reader", pass: moved && selected, actual: { moved, selected } },
        { name: "the PDF shows the moved line on page 6", pass: onScreen },
        { name: "its new rectangle covers the words on page 6", pass: place?.page === 5 && linesUp(place.rects, box), actual: { place, box } },
        {
          name: "words that are on no page say so and offer no 重新定位",
          pass: notFound && notFoundText?.includes("找不到這段文字") === true && offersRelocate === 0,
          actual: { notFoundText, offersRelocate },
        },
        { name: "after a restart it is still on 第 6 頁 with the same rectangle", pass: keptOnSix && JSON.stringify(keptPlace) === JSON.stringify(place), actual: keptPlace },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
