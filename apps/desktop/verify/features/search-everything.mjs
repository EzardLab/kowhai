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
const searchKey = process.platform === "darwin" ? "Meta+K" : "Control+K";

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

async function search(window, query) {
  const palette = window.getByTestId("search-palette");
  if (!(await palette.isVisible())) {
    await window.keyboard.press(searchKey);
  }
  await palette.waitFor({ state: "visible", timeout: 5_000 });
  await window.getByTestId("search-input").fill(query);
  return palette;
}

export async function searchEverythingFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-search-"));
  const shots = [];
  let current;
  try {
    const writeClaimLibrary = await loadClaimSeed();
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
      { text: "第六頁說明這句話可以被引用。", page: 5, exact: quotedText, confirmed: true },
      { text: "這則還沒有人確認。", page: 0, exact: "Page one opens the paper.", confirmed: false },
    ]);
    current = await launch(userDataDir);
    const { window } = current;
    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    await line(window, "Page one opens the paper.").waitFor({ state: "visible", timeout: 30_000 });
    await window.getByTestId("nav-library").click();

    const palette = await search(window, "page");
    const group = (kind) => palette.getByTestId(`search-group-${kind}`).getByTestId("search-hit");
    const grouped = await waitFor(async () => (await group("paper").count()) === 1 && (await group("claim").count()) === 2 && (await group("pdf-text").count()) > 0, 30_000);
    const paperText = await group("paper").first().textContent().catch(() => null);
    const confirmedBadge = await group("claim").filter({ hasText: "sixth page" }).getByTestId("search-hit-badge").textContent().catch(() => null);
    const pendingBadge = await group("claim").filter({ hasText: "Page one opens" }).getByTestId("search-hit-badge").textContent().catch(() => null);
    const groupOrder = await palette.locator('[data-testid^="search-group-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
    shots.push(await evidence.screenshot(window, "search-everything-groups.png"));

    await search(window, "sixth page");
    const textHit = group("pdf-text");
    const textFound = await waitFor(async () => (await textHit.count()) === 1, 30_000);
    const textMeta = await textHit.getByTestId("search-hit-meta").textContent().catch(() => null);
    await window.keyboard.press("ArrowDown");
    const moved = (await textHit.getAttribute("aria-selected").catch(() => null)) === "true";
    await window.keyboard.press("Enter");
    const closed = await waitFor(async () => !(await palette.isVisible()));
    const onReader = await waitFor(async () => (await window.getByTestId("app-root").getAttribute("data-screen")) === "reader");
    const landed = await waitFor(() => inView(window, quotedText), 30_000);
    shots.push(await evidence.screenshot(window, "search-everything-landed.png"));

    await line(window, quotedText).click();
    await window.keyboard.press(searchKey);
    const fromReader = await waitFor(() => palette.isVisible(), 5_000);
    await window.keyboard.press("Escape");
    const escaped = await waitFor(async () => !(await palette.isVisible()));

    await window.getByTestId("reader-panel-note").click();
    await window.getByTestId("reader-note").getByTestId("note-editor").click();
    await window.keyboard.type("Compare with the thermal loop data.");
    await window.getByTestId("reader-panel-marks").click();
    const saved = await waitFor(() => window.evaluate(() => globalThis.kowhai.search.library("thermal loop").then((found) => found.hits.length === 1)));
    await search(window, "thermal loop");
    const noteFound = await waitFor(async () => (await group("note").count()) === 1);
    shots.push(await evidence.screenshot(window, "search-everything-note.png"));
    await window.keyboard.press("Enter");
    const noteShown = await waitFor(async () => (await window.getByTestId("reader-panel-note").getAttribute("aria-pressed")) === "true" && (await window.getByTestId("reader-note").isVisible()));
    const errors = await window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(window, "search-everything-note-open.png"));

    return {
      checks: [
        {
          name: "Ctrl+K (⌘K on macOS) opens the palette; typing 'page' shows 論文, AI 論點 and PDF 內文 groups in that order",
          pass: grouped && (paperText ?? "").includes("Eight page paper") && groupOrder.join(",") === "search-group-paper,search-group-claim,search-group-pdf-text",
          actual: { grouped, paperText, groupOrder },
        },
        { name: "claims are marked 已確認 or 待確認", pass: confirmedBadge === "已確認" && pendingBadge === "待確認", actual: { confirmedBadge, pendingBadge } },
        { name: "'sixth page' finds the PDF text on 第 6 頁, ↓ selects it", pass: textFound && textMeta === "Eight page paper · 第 6 頁" && moved, actual: { textFound, textMeta, moved } },
        { name: "Enter closes the palette and the reader shows the line on page 6", pass: closed && onReader && landed, actual: { closed, onReader, landed } },
        { name: "Ctrl+K also opens it while the PDF has focus, and Esc closes it", pass: fromReader && escaped, actual: { fromReader, escaped } },
        { name: "a word from the paper's note finds it, and Enter opens the 筆記 side", pass: saved && noteFound && noteShown, actual: { saved, noteFound, noteShown } },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
