import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
const stream = join(repoRoot, "packages/agent-runner/test/fixtures/claims/synthetic-loop-twin/stream.jsonl");
const pdf = join(appDir, "e2e/fixtures/eight-page-paper.pdf");

async function waitFor(probe, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe()) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function installFakeClaude(bin) {
  if (process.platform === "win32") {
    const shim = join(bin, "claude.cmd");
    await writeFile(shim, `@"${process.execPath}" "${fakeClaude}" %*\r\n`);
    return shim;
  }
  const shim = join(bin, "claude");
  await writeFile(shim, `#!/bin/sh\nexec "${process.execPath}" "${fakeClaude}" "$@"\n`);
  await chmod(shim, 0o755);
  return shim;
}

export async function extractClaimsFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-claims-"));
  const seenFile = join(root, "seen.json");
  const shim = await installFakeClaude(root);
  const env = { ...process.env, KOWHAI_CLAUDE_PATH: shim, FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seenFile };
  const shots = [];
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${join(root, "profile")}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(pdf);
    const textShown = await window
      .frameLocator('[data-testid="reader-frame"]')
      .frameLocator('iframe[src*="viewer.html"]')
      .locator(".textLayer span")
      .first()
      .waitFor({ state: "visible", timeout: 30_000 })
      .then(() => true, () => false);
    await showAllPapers(window);
    await window.getByTestId("library-row").first().click();
    const extract = window.getByTestId("paper-extract-claims");
    const readyBefore = await extract.isEnabled();
    shots.push(await evidence.screenshot(window, "extract-claims-ready.png"));
    await extract.click();
    const report = window.getByTestId("paper-claims-report");
    const finished = await waitFor(async () => (await report.getAttribute("data-ok").catch(() => null)) === "true");
    const line = await report.textContent();
    shots.push(await evidence.screenshot(window, "extract-claims-report.png"));
    const seen = await readFile(seenFile, "utf8").catch(() => "");
    await window.getByTestId("paper-claims-review").click();
    await window.getByTestId("review-screen").waitFor({ state: "visible", timeout: 15_000 });
    const claimsShown = await waitFor(async () => (await window.getByTestId("review-claim").count()) === 7, 15_000);
    const count = await window.getByTestId("review-count").textContent();
    shots.push(await evidence.screenshot(window, "extract-claims-review.png"));
    return {
      checks: [
        { name: "the PDF opens and joins the library", pass: textShown },
        { name: "請 AI 擷取論點 is ready for a paper with a PDF", pass: readyBefore },
        { name: "the report says seven claims wait in 待確認", pass: finished && line?.startsWith("AI 提出 7 則論點，等你在「待確認」確認。") === true, actual: line },
        { name: "the AI was given all eight pages and the claims prompt", pass: seen.includes("page-008.txt") && !seen.includes("page-009.txt") && seen.includes("List the paper's main claims") },
        { name: "到「待確認」 shows the seven claims to review", pass: claimsShown && count === "7 個待確認", actual: count },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
