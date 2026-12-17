import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const quotedText = "Quote this line from the sixth page.";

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

function viewer(window) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, pdf: reader.frameLocator('iframe[src*="viewer.html"]') };
}

function line(window, text) {
  return viewer(window).pdf.locator(".textLayer span", { hasText: text }).first();
}

async function inView(window, text) {
  if ((await line(window, text).count()) === 0) {
    return false;
  }
  return line(window, text).evaluate((element) => {
    const box = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView;
    return view !== null && box.bottom > 0 && box.top < view.innerHeight && box.right > 0 && box.left < view.innerWidth;
  });
}

async function where(window, text) {
  if ((await line(window, text).count()) === 0) {
    return "not rendered";
  }
  return line(window, text).evaluate((element) => {
    const box = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView;
    const container = element.ownerDocument.getElementById("viewerContainer");
    return {
      top: Math.round(box.top),
      bottom: Math.round(box.bottom),
      viewHeight: view?.innerHeight,
      scrollTop: container?.scrollTop,
      containerHeight: container?.clientHeight,
      pageHeight: element.closest(".page")?.getBoundingClientRect().height,
    };
  });
}

async function openPaper(window) {
  await window.getByTestId("open-pdf").setInputFiles(paperFile);
  await window.getByTestId("open-pdf-name").waitFor({ state: "visible", timeout: 15_000 });
}

async function showPage(window, page) {
  await viewer(window).pdf.locator(`.page[data-page-number="${page}"]`).scrollIntoViewIfNeeded({ timeout: 30_000 });
}

async function highlight(window, text) {
  await showPage(window, 6);
  const target = line(window, text);
  await target.scrollIntoViewIfNeeded({ timeout: 30_000 });
  const tool = viewer(window).reader.locator(".toolbar-button.highlight");
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
  const box = await target.boundingBox();
  if (box === null) {
    throw new Error(`The line "${text}" has no position on screen`);
  }
  const middle = box.y + box.height / 2;
  await window.mouse.move(box.x + 1, middle);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width + 24, middle, { steps: 10 });
  await window.mouse.up();
}

async function openNote(window) {
  await window.getByTestId("nav-notes").click();
  await waitFor(async () => (await window.getByTestId("notes-screen").getAttribute("data-state")) === "ready");
  const paper = window.getByTestId("notes-paper").filter({ hasText: "eight-page-paper" });
  await paper.waitFor({ state: "visible", timeout: 15_000 });
  await paper.click();
  await window.getByTestId("note-editor").waitFor({ state: "visible", timeout: 15_000 });
}

export async function quoteJumpFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-quote-jump-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    await current.window.getByTestId("nav-reader").click();
    await openPaper(current.window);
    await highlight(current.window, quotedText);
    const highlighted = await waitFor(async () => (await current.window.getByTestId("annotation-event").getAttribute("data-page")) === "6");
    const pageAfterHighlight = await current.window.getByTestId("reader-page").getAttribute("data-page");
    await showPage(current.window, 1);
    await line(current.window, "Page one opens the paper.").scrollIntoViewIfNeeded({ timeout: 30_000 });
    const pageOne = await waitFor(async () => (await current.window.getByTestId("reader-page").getAttribute("data-page")) === "1");
    const awayFromQuote = await waitFor(async () => !(await inView(current.window, quotedText)));
    const positions = { pageOneLine: await where(current.window, "Page one opens the paper."), quoteLine: await where(current.window, quotedText) };

    await openNote(current.window);
    await current.window.getByTestId("note-editor").click();
    await current.window.getByTestId("note-quote-annotation").first().click();
    const jump = current.window.getByTestId("note-quote-jump");
    await jump.waitFor({ state: "visible", timeout: 15_000 });
    const jumpLabel = await jump.textContent();
    shots.push(await evidence.screenshot(current.window, "quote-jump-note.png"));
    await jump.click();
    const readerShown = await waitFor(async () => (await current.window.getByTestId("app-root").getAttribute("data-screen")) === "reader");
    const landed = await waitFor(() => inView(current.window, quotedText));
    const noAsk = (await current.window.getByTestId("reader-jump").count()) === 0;
    shots.push(await evidence.screenshot(current.window, "quote-jump-landed.png"));
    await current.app.close();

    current = await launch(userDataDir);
    await openNote(current.window);
    await current.window.getByTestId("note-quote-jump").click();
    const landedFromStore = await waitFor(() => inView(current.window, quotedText), 30_000);
    const noAskFromStore = (await current.window.getByTestId("reader-jump").count()) === 0;
    shots.push(await evidence.screenshot(current.window, "quote-jump-stored.png"));
    await current.app.close();

    const papers = join(userDataDir, "papers");
    for (const name of await readdir(papers)) {
      await rm(join(papers, name));
    }
    current = await launch(userDataDir);
    await openNote(current.window);
    await current.window.getByTestId("note-quote-jump").click();
    const askShown = await waitFor(async () => ((await current.window.getByTestId("reader-jump").textContent()) ?? "").includes("要跳到「eight-page-paper」第 6 頁"));
    const noticeText = await current.window.getByTestId("reader-notice").textContent({ timeout: 5_000 }).catch(() => null);
    shots.push(await evidence.screenshot(current.window, "quote-jump-ask.png"));
    await openPaper(current.window);
    const landedAfterOpen = await waitFor(() => inView(current.window, quotedText), 30_000);
    const askGone = await waitFor(async () => (await current.window.getByTestId("reader-jump").count()) === 0);
    const errors = await current.window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(current.window, "quote-jump-reopened.png"));

    return {
      checks: [
        { name: "a highlight on page 6 is saved, and the reader shows 第 1 頁 after scrolling back to the top", pass: highlighted && pageOne && awayFromQuote, actual: { highlighted, pageOne, awayFromQuote, pageAfterHighlight, ...positions } },
        { name: "the quote in the note offers 第 6 頁 · 回到原文", pass: jumpLabel === "第 6 頁 · 回到原文", actual: jumpLabel },
        { name: "clicking it opens the reader with the highlighted line on screen", pass: readerShown && landed && noAsk, actual: { readerShown, landed, noAsk } },
        { name: "after a restart, the quote opens the PDF kept on this computer at the highlighted line, without asking", pass: landedFromStore && noAskFromStore, actual: { landedFromStore, noAskFromStore } },
        { name: "with the kept PDF gone, the reader asks for this paper's PDF and says it is not on this computer", pass: askShown && (noticeText ?? "").includes("還沒同步到這台電腦"), actual: { askShown, noticeText } },
        { name: "opening the PDF lands on the highlighted line and clears the ask", pass: landedAfterOpen && askGone, actual: { landedAfterOpen, askGone } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
