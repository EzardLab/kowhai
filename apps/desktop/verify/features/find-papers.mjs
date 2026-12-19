import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(appDir, "../..");
const fakeClaude = join(repoRoot, "packages/agent-runner/test/fake-claude.mjs");
const stream = join(repoRoot, "packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl");
const recordings = join(appDir, "e2e/fixtures/find-papers-lookup.json");
const twinTitle = "A reduced-order digital twin of a heated test loop";
const surrogateTitle = "Physics-informed surrogates for natural circulation loops";

async function waitFor(probe, timeoutMs = 15_000) {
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

async function launch(userDataDir, shim) {
  const env = {
    ...process.env,
    KOWHAI_CLAUDE_PATH: shim,
    KOWHAI_LOOKUP_RECORDINGS: recordings,
    FAKE_CLAUDE_MODE: "replay",
    FAKE_CLAUDE_REPLAY: stream,
  };
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-find-papers").click();
  await window.getByTestId("find-screen").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

export async function findPapersFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-find-"));
  const userDataDir = join(root, "profile");
  const shim = await installFakeClaude(root);
  const card = (window, title) => window.getByTestId("find-candidate").filter({ hasText: title });
  const count = (window) => window.getByTestId("find-count").textContent();
  const shots = [];
  let app;
  try {
    const first = await launch(userDataDir, shim);
    app = first.app;
    const { window } = first;
    const emptyCount = await count(window);
    shots.push(await evidence.screenshot(window, "find-papers-empty.png"));
    await window.getByTestId("find-topic").fill("digital twins of heated test loops");
    await window.getByTestId("find-start").click();
    await window.getByTestId("find-report-line").waitFor({ state: "visible", timeout: 30_000 });
    const headline = await window.getByTestId("find-report-line").textContent();
    const skipped = await window.getByTestId("find-skipped").locator("li").count();
    const foundCount = await count(window);
    const citation = await card(window, twinTitle).textContent();
    for (const theme of ["light", "dark"]) {
      await window.evaluate((value) => {
        globalThis.document.documentElement.dataset["theme"] = value;
      }, theme);
      shots.push(await evidence.screenshot(window, `find-papers-found-${theme}.png`));
    }
    await window.evaluate(() => {
      delete globalThis.document.documentElement.dataset["theme"];
    });
    await card(window, twinTitle).getByTestId("find-confirm").click();
    await waitFor(async () => (await count(window)) === "2 篇等你確認");
    await card(window, surrogateTitle).getByTestId("find-reject").click();
    await card(window, surrogateTitle).getByTestId("find-reject-reason").fill("跟主題無關");
    await card(window, surrogateTitle).getByTestId("find-reject-save").click();
    await waitFor(async () => (await count(window)) === "1 篇等你確認");
    const afterReview = await count(window);
    shots.push(await evidence.screenshot(window, "find-papers-reviewed.png"));
    await showAllPapers(window);
    const inLibrary = await waitFor(async () => ((await window.getByTestId("library-rows").textContent()) ?? "").includes(twinTitle));
    await app.close();
    app = undefined;
    const again = await launch(userDataDir, shim);
    app = again.app;
    const keptCount = await count(again.window);
    await again.window.getByTestId("find-done").locator("summary").click();
    const verified = await again.window.locator('[data-testid="find-candidate"][data-state="verified"]').count();
    const reason = await again.window.getByTestId("find-reject-reason-shown").textContent();
    const agentReason = await again.window.locator('[data-testid="find-candidate"][data-state="rejected"]').getByTestId("find-candidate-reason").textContent();
    shots.push(await evidence.screenshot(again.window, "find-papers-rejected.png"));
    return {
      checks: [
        { name: "nothing waits before a search", pass: emptyCount === "0 篇等你確認", actual: emptyCount },
        { name: "the search reports 7 found and 3 new", pass: headline === "AI 找到 7 篇，3 篇新的等你確認。", actual: headline },
        { name: "papers that were not stored are listed with why", pass: skipped === 4, actual: skipped },
        { name: "three found papers wait for review", pass: foundCount === "3 篇等你確認", actual: foundCount },
        { name: "a card shows the looked-up authors, journal and year", pass: citation?.includes("Rivera、Okafor · Journal of Synthetic Test Data · 2025") === true, actual: citation },
        { name: "adding one and rejecting one leaves one waiting", pass: afterReview === "1 篇等你確認", actual: afterReview },
        { name: "the added paper is in the library", pass: inLibrary },
        { name: "a rejected paper still shows the AI's reason", pass: agentReason?.includes("Trains a surrogate that runs fast enough for online use.") === true, actual: agentReason },
        { name: "the review is kept after a restart", pass: keptCount === "1 篇等你確認" && verified === 1 && reason === "退回原因：跟主題無關", actual: { keptCount, verified, reason } },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}
