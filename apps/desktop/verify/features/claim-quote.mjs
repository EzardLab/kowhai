import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const quotedText = "Quote this line from the sixth page.";
const confirmedClaim = "第六頁說明這句話可以被引用。";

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

async function loadClaimSeed() {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const module = await server.ssrLoadModule(join(appDir, "e2e/seed-library.ts"));
    return module.writeClaimLibrary;
  } finally {
    await server.close();
  }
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

function line(window, text) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: text }).first();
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

export async function claimQuoteFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-claim-quote-"));
  const shots = [];
  let current;
  try {
    const writeClaimLibrary = await loadClaimSeed();
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
      { text: confirmedClaim, page: 5, exact: quotedText, confirmed: true },
      { text: "這則還沒有人確認。", page: 1, exact: "Page one opens the paper.", confirmed: false },
    ]);

    current = await launch(userDataDir);
    await current.window.getByTestId("open-pdf").setInputFiles(paperFile);
    const cards = current.window.getByTestId("reader-claim");
    const listed = await waitFor(async () => (await cards.count()) === 2);
    const quotable = await current.window.getByTestId("reader-claim-quote").count();
    await cards.filter({ hasText: confirmedClaim }).getByTestId("reader-claim-quote").click();
    const note = current.window.getByTestId("reader-note");
    const jump = note.getByTestId("note-claim-jump");
    await jump.waitFor({ state: "visible", timeout: 15_000 });
    const quoted = await note.getByTestId("note-claim-text").textContent();
    const jumpLabel = await jump.textContent();
    shots.push(await evidence.screenshot(current.window, "claim-quote-note.png"));
    await jump.click();
    const landed = await waitFor(() => inView(current.window, quotedText), 30_000);
    const noteStays = await note.isVisible();
    const onPageSix = await waitFor(async () => (await current.window.getByTestId("reader-page").getAttribute("data-page")) === "6");
    const errors = await current.window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(current.window, "claim-quote-landed.png"));
    await current.app.close();

    current = await launch(userDataDir);
    await current.window.getByTestId("nav-library").click();
    await current.window.getByTestId("library-row").click();
    const kept = current.window.getByTestId("paper-note");
    const keptText = await kept.getByTestId("note-claim-text").textContent({ timeout: 15_000 }).catch(() => null);
    const keptLabel = await kept.getByTestId("note-claim-jump").textContent({ timeout: 5_000 }).catch(() => null);
    shots.push(await evidence.screenshot(current.window, "claim-quote-library.png"));

    return {
      checks: [
        { name: "of the two claims beside the PDF, only the confirmed one can be quoted", pass: listed && quotable === 1, actual: { listed, quotable } },
        { name: "引用到筆記 puts the claim in the note with AI 論點 · 第 6 頁 · 回到原文", pass: quoted === confirmedClaim && jumpLabel === "AI 論點 · 第 6 頁 · 回到原文", actual: { quoted, jumpLabel } },
        { name: "clicking it lands on page 6 with the source line on screen and the note still beside it", pass: landed && onPageSix && noteStays, actual: { landed, onPageSix, noteStays } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
        { name: "the quoted claim is in the paper's note in the library after a restart", pass: keptText === confirmedClaim && keptLabel === "AI 論點 · 第 6 頁 · 回到原文", actual: { keptText, keptLabel } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
