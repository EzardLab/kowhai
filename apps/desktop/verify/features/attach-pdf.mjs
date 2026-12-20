import { readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const exportFile = resolve(appDir, "../../packages/importer/test/fixtures/zotero/library.json");
const paperFile = join(appDir, "e2e/fixtures/sample-paper.pdf");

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

const textOf = async (locator) => ((await locator.textContent()) ?? "").trim();

function storedPdfs(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /^[0-9a-f]{64}\.pdf$/u.test(entry.name)).length;
}

async function selectPaper(window, title) {
  const row = window.getByTestId("library-rows").getByRole("button", { name: new RegExp(title, "u") });
  await row.waitFor({ state: "visible", timeout: 15_000 });
  if ((await row.getAttribute("aria-expanded")) !== "true") {
    await row.click();
  }
}

export async function attachPdfFeature({ evidence }) {
  const userData = await mkdtemp(join(tmpdir(), "kowhai-verify-attach-pdf-"));
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userData}`], cwd: appDir, env });
  const shots = [];
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-import").click();
    await window.getByTestId("import-file").setInputFiles(exportFile);
    const imported = await waitFor(async () => (await textOf(window.getByTestId("import-summary"))) === "新增 20 篇");

    await showAllPapers(window);
    await selectPaper(window, "Deep learning");
    const offered = (await textOf(window.getByTestId("paper-pdf"))) === "僅書目，沒有 PDF" && (await window.getByTestId("paper-attach-pdf").isVisible());
    shots.push(await evidence.screenshot(window, "attach-pdf-before.png"));

    await window.getByTestId("paper-attach-pdf-file").setInputFiles(paperFile);
    const attachedLine = await waitFor(async () => (await textOf(window.getByTestId("paper-attach-pdf-report"))) === "已加入「sample-paper.pdf」，可以開始閱讀。");
    const marked = await waitFor(async () => (await textOf(window.getByTestId("paper-pdf"))) === "有 PDF");
    const buttonGone = (await window.getByTestId("paper-attach-pdf").count()) === 0;
    const summary = await textOf(window.getByTestId("library-summary"));
    const kept = storedPdfs(userData);
    shots.push(await evidence.screenshot(window, "attach-pdf-attached.png"));

    await selectPaper(window, "Attention Is All You Need");
    await window.getByTestId("paper-attach-pdf-file").setInputFiles(paperFile);
    const refusal = "沒有加入：這個 PDF 已經是「Deep learning」的，沒有再放一次";
    const refused = await waitFor(async () => (await textOf(window.getByTestId("paper-attach-pdf-report"))) === refusal);
    const secondStillBare = (await textOf(window.getByTestId("paper-pdf"))) === "僅書目，沒有 PDF";
    shots.push(await evidence.screenshot(window, "attach-pdf-refused.png"));

    await selectPaper(window, "Deep learning");
    await window.getByTestId("paper-read").click();
    const nameShown = await waitFor(async () => (await textOf(window.getByTestId("open-pdf-name"))) === "Deep learning.pdf");
    const textShown = await waitFor(
      () => window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().isVisible(),
      30_000,
    );
    const errors = await window.getByTestId("reader-error").count();
    shots.push(await evidence.screenshot(window, "attach-pdf-reader.png"));

    return {
      checks: [
        { name: "the Zotero export adds 20 papers without PDFs", pass: imported },
        { name: "a paper without a PDF offers 加入 PDF in its details", pass: offered },
        {
          name: "choosing sample-paper.pdf (no DOI) attaches it to that paper and keeps one copy",
          pass: attachedLine && marked && buttonGone && summary === "20 篇，1 篇有 PDF" && kept === 1,
          actual: { attachedLine, marked, buttonGone, summary, kept },
        },
        { name: "the same file is refused for a second paper, which stays without a PDF", pass: refused && secondStillBare, actual: { refused, secondStillBare } },
        { name: "開始閱讀 opens the attached PDF in the reader with no error", pass: nameShown && textShown && errors === 0, actual: { nameShown, textShown, errors } },
      ],
      screenshots: shots,
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
