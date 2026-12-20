import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");

async function waitFor(probe, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function seed(userDataDir) {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const { citedPaper, writeCitationLibrary } = await server.ssrLoadModule(join(appDir, "e2e/seed-citations.ts"));
    writeCitationLibrary(join(userDataDir, "library.kowhai"), await readFile(paperFile));
    return citedPaper;
  } finally {
    await server.close();
  }
}

export async function copyCitationsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-citations-"));
  const exportDir = await mkdtemp(join(tmpdir(), "kowhai-verify-citations-export-"));
  const shots = [];
  let app;
  try {
    const paper = await seed(userDataDir);
    const env = { ...process.env, KOWHAI_NOTE_EXPORT_FOLDER: exportDir };
    delete env["KOWHAI_SAMPLE_LIBRARY"];
    delete env["KOWHAI_SYNC_FOLDER"];
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
    const clipboard = () => app.evaluate(({ clipboard: board }) => board.readText());

    await window.getByTestId("nav-library").click();
    const row = window.getByTestId("library-row").filter({ hasText: paper.title });
    await row.click();
    await window.getByTestId("paper-copy-apa").click();
    const apaShown = await waitFor(async () => (await window.getByTestId("citation-message").textContent()) === "已複製 APA 引用");
    const apa = await clipboard();
    shots.push(await evidence.screenshot(window, "copy-citations-apa.png"));

    await row.click({ button: "right" });
    shots.push(await evidence.screenshot(window, "copy-citations-menu.png"));
    await window.getByTestId("paper-menu").getByTestId("paper-menu-item").filter({ hasText: "複製 BibTeX" }).click();
    const bibtexShown = await waitFor(async () => (await window.getByTestId("paper-folder-message").textContent()) === "已複製 BibTeX");
    const bibtex = await clipboard();

    await window.getByTestId("paper-export-note").click();
    const fileName = `${paper.title}.md`;
    const exported = await waitFor(async () => (await window.getByTestId("citation-message").textContent()) === `已把筆記存成 ${fileName}`);
    const markdown = await readFile(join(exportDir, fileName), "utf8").catch(() => "");
    shots.push(await evidence.screenshot(window, "copy-citations-export.png"));
    const markdownShot = await evidence.file("copy-citations-note.md", markdown);

    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    const card = window.getByTestId("annotation-event").first();
    const cardShown = await waitFor(async () => (await card.getAttribute("data-page")) === "6");
    await card.getByTestId("annotation-copy-citation").click();
    const quoteShown = await waitFor(async () => (await window.getByTestId("annotation-copy-message").textContent()) === "已複製引文和出處");
    const quote = await clipboard();
    shots.push(await evidence.screenshot(window, "copy-citations-quote.png"));

    return {
      checks: [
        { name: "複製 APA in a paper's details puts its APA reference on the clipboard and says so", pass: apaShown && apa === paper.apa, actual: apa },
        { name: "right-click 複製 BibTeX puts a BibTeX entry with the DOI on the clipboard", pass: bibtexShown && bibtex.startsWith("@article{lovelace2021") && bibtex.includes("doi = {10.1234/engines.2021.6}"), actual: bibtex },
        {
          name: "匯出筆記 saves a Markdown file with the reference, note, quoted highlight and confirmed claim",
          pass:
            exported &&
            markdown.includes(paper.apa) &&
            markdown.includes(paper.note) &&
            markdown.includes("> (Lovelace & Babbage, 2021, p. 6)") &&
            markdown.includes(`- ${paper.claim}（第 6 頁）`),
          actual: markdown,
        },
        { name: "a highlight card copies the quote with author, year and page", pass: cardShown && quoteShown && quote === paper.quote, actual: quote },
      ],
      screenshots: [...shots, markdownShot],
    };
  } finally {
    await app?.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(exportDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
