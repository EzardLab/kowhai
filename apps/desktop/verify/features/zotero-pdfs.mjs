import { readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function loadExportWriter() {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    return await server.ssrLoadModule(join(appDir, "e2e/zotero-export.ts"));
  } finally {
    await server.close();
  }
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

async function launch(userDataDir, syncFolder) {
  const env = { ...process.env, KOWHAI_SYNC_FOLDER: syncFolder };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function syncNow(window) {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  return waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok", 60_000);
}

function storedPdfs(folder) {
  try {
    return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /^[0-9a-f]{64}\.pdf$/u.test(entry.name)).length;
  } catch {
    return 0;
  }
}

async function readPaper(window, title, pageText = title) {
  await showAllPapers(window);
  await window.getByRole("button", { name: new RegExp(title, "u") }).click();
  await window.getByTestId("paper-read").click();
  return waitFor(
    () =>
      window
        .frameLocator('[data-testid="reader-frame"]')
        .frameLocator('iframe[src*="viewer.html"]')
        .locator(".textLayer span", { hasText: pageText })
        .first()
        .isVisible(),
    30_000,
  );
}

export async function zoteroPdfsFeature({ evidence }) {
  const { paperTitle, writeZoteroExport } = await loadExportWriter();
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-zotero-pdfs-"));
  const shared = join(root, "shared");
  const dirA = join(root, "a");
  const dirB = join(root, "b");
  const rdf = writeZoteroExport(join(root, "export"), {
    papers: 320,
    missing: new Set([5, 50, 150, 300]),
    twoPdfs: new Set([7, 50]),
    snapshots: new Set([1, 2, 3]),
    topFolders: 10,
    subfoldersEach: 2,
  });
  const shots = [];
  let current;
  try {
    current = await launch(dirA, shared);
    await current.window.getByTestId("nav-import").click();
    await current.window.getByTestId("import-file").setInputFiles(rdf);
    const summary = current.window.getByTestId("import-summary");
    const expected = "新增 320 篇，放進 30 個資料夾，帶進 317 個 PDF，3 筆無法讀取";
    const imported = await waitFor(async () => (await summary.textContent()) === expected, 60_000);
    const summaryText = await summary.textContent();
    const missingLines = await current.window.getByTestId("import-problems").locator("li").allTextContents();
    shots.push(await evidence.screenshot(current.window, "zotero-pdfs-import.png"));
    const storedOnA = storedPdfs(dirA);

    await current.window.getByTestId("import-file").setInputFiles(rdf);
    const again = await waitFor(async () => ((await summary.textContent()) ?? "").startsWith("新增 0 篇，320 篇已在書庫"), 60_000);
    const againText = await summary.textContent();
    const storedAfterAgain = storedPdfs(dirA);

    await showAllPapers(current.window);
    const marks = current.window.getByTestId("library-row-pdf");
    await waitFor(async () => (await marks.count()) === 320);
    const pdfMarks = await marks.evaluateAll((cells) => cells.filter((cell) => cell.getAttribute("data-pdf") === "true" && cell.textContent === "PDF").length);
    const referenceMarks = await marks.evaluateAll((cells) => cells.filter((cell) => cell.getAttribute("data-pdf") === "false" && cell.textContent === "僅書目").length);
    const librarySummary = await current.window.getByTestId("library-summary").textContent();
    await current.window.getByTestId("library-sort-pdf").click();
    await current.window.getByTestId("library-sort-pdf").click();
    const referencesFirst = await waitFor(async () => (await marks.evaluateAll((cells) => cells.slice(0, 4).map((cell) => cell.getAttribute("data-pdf")).join())) === "false,false,false,true");
    shots.push(await evidence.screenshot(current.window, "zotero-pdfs-marks.png"));

    const opensOnA = await readPaper(current.window, paperTitle(1));
    shots.push(await evidence.screenshot(current.window, "zotero-pdfs-reader.png"));
    const fallbackOpens = await readPaper(current.window, paperTitle(50), "Supplement 50");
    const syncedA = await syncNow(current.window);
    await current.app.close();

    current = await launch(dirB, shared);
    const syncedB = await syncNow(current.window);
    const arrivedOnB = await waitFor(async () => storedPdfs(dirB) === 317, 60_000);
    const opensOnB = await readPaper(current.window, paperTitle(320));
    shots.push(await evidence.screenshot(current.window, "zotero-pdfs-other-computer.png"));

    return {
      checks: [
        { name: "a Zotero export with files adds 320 papers, 30 folders and 317 PDFs", pass: imported, actual: summaryText },
        {
          name: "the 3 papers whose PDF is not in the export are listed",
          pass: missingLines.length === 3 && missingLines.every((line) => line.includes("匯出資料夾裡找不到它的 PDF")),
          actual: missingLines,
        },
        { name: "317 PDFs are kept under papers/ by their sha256", pass: storedOnA === 317, actual: storedOnA },
        { name: "importing the same export again adds no paper and no PDF", pass: again && !(againText ?? "").includes("帶進") && storedAfterAgain === 317, actual: { againText, storedAfterAgain } },
        {
          name: "the library marks 317 papers PDF and 3 僅書目, and sorts by it",
          pass: pdfMarks === 317 && referenceMarks === 3 && librarySummary === "320 篇，317 篇有 PDF" && referencesFirst,
          actual: { pdfMarks, referenceMarks, librarySummary, referencesFirst },
        },
        { name: "開始閱讀 opens an imported paper's PDF", pass: opensOnA, actual: opensOnA },
        { name: "a paper whose first PDF is missing gets its second one", pass: fallbackOpens, actual: fallbackOpens },
        { name: "after a sync, the other computer has all 317 PDFs and opens one", pass: syncedA && syncedB && arrivedOnB && opensOnB, actual: { syncedA, syncedB, arrivedOnB, opensOnB } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
