import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";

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

async function openNote(window) {
  await window.getByTestId("nav-notes").click();
  await window.locator('[data-testid="notes-screen"][data-state="ready"]').waitFor({ state: "visible", timeout: 15_000 });
  await window.getByTestId("notes-paper").filter({ hasText: "Eight page paper" }).click();
  await window.getByTestId("note-editor").waitFor({ state: "visible", timeout: 15_000 });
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
    await openNote(current.window);
    const listed = await current.window.getByTestId("note-claim").count();
    const listedText = await current.window.getByTestId("note-claim").first().textContent();
    const waiting = await current.window.getByTestId("note-claims-waiting").textContent();
    await current.window.getByTestId("note-editor").click();
    await current.window.getByTestId("note-quote-claim").click();
    const jump = current.window.getByTestId("note-claim-jump");
    await jump.waitFor({ state: "visible", timeout: 15_000 });
    const quoted = await current.window.getByTestId("note-claim-text").textContent();
    const jumpLabel = await jump.textContent();
    shots.push(await evidence.screenshot(current.window, "claim-quote-note.png"));
    await jump.click();
    const readerShown = await waitFor(async () => (await current.window.getByTestId("app-root").getAttribute("data-screen")) === "reader");
    const askShown = await waitFor(async () => ((await current.window.getByTestId("reader-jump").textContent()) ?? "").includes("要跳到「Eight page paper」第 6 頁"));
    shots.push(await evidence.screenshot(current.window, "claim-quote-ask.png"));
    await current.window.getByTestId("open-pdf").setInputFiles(paperFile);
    const landed = await waitFor(() => inView(current.window, quotedText), 30_000);
    const notPageOne = (await current.window.getByTestId("reader-page").getAttribute("data-page")) !== "1";
    const askGone = await waitFor(async () => (await current.window.getByTestId("reader-jump").count()) === 0);
    const errors = await current.window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(current.window, "claim-quote-landed.png"));
    await current.app.close();

    current = await launch(userDataDir);
    await openNote(current.window);
    const keptText = await current.window.getByTestId("note-claim-text").textContent().catch(() => null);
    const keptLabel = await current.window.getByTestId("note-claim-jump").textContent().catch(() => null);

    return {
      checks: [
        { name: "the notes panel lists the one confirmed AI claim and counts the one still waiting", pass: listed === 1 && (listedText ?? "").includes(confirmedClaim) && (waiting ?? "").includes("還有 1 則論點"), actual: { listed, listedText, waiting } },
        { name: "引用到筆記 puts the claim in the note with AI 論點 · 第 6 頁 · 回到原文", pass: quoted === confirmedClaim && jumpLabel === "AI 論點 · 第 6 頁 · 回到原文", actual: { quoted, jumpLabel } },
        { name: "clicking it opens the reader, which asks for this paper's PDF", pass: readerShown && askShown, actual: { readerShown, askShown } },
        { name: "opening the PDF lands on page 6 with the claim's source line on screen", pass: landed && notPageOne && askGone, actual: { landed, notPageOne, askGone } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
        { name: "the quoted claim is kept after a restart", pass: keptText === confirmedClaim && keptLabel === "AI 論點 · 第 6 頁 · 回到原文", actual: { keptText, keptLabel } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
