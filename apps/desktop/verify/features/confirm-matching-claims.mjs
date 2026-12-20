import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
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

async function seedReader(userDataDir) {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const { writeClaimLibrary } = await server.ssrLoadModule(join(appDir, "e2e/seed-library.ts"));
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
      { text: "第一頁的論點。", page: 0, exact: "Page one opens the paper.", confirmed: false },
      { text: "找不到出處的論點。", page: 2, exact: "Words this paper never had.", confirmed: false },
      { text: "第六頁的論點。", page: 5, exact: "Quote this line from the sixth page.", confirmed: false },
    ]);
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

export async function confirmMatchingClaimsFeature({ evidence }) {
  const tasksDir = await mkdtemp(join(tmpdir(), "kowhai-verify-confirm-matching-"));
  const readerDir = await mkdtemp(join(tmpdir(), "kowhai-verify-confirm-matching-reader-"));
  const shots = [];
  let current;
  try {
    await copyFile(join(appDir, "e2e/fixtures/review-library.kowhai"), join(tasksDir, "library.kowhai"));
    current = await launch(tasksDir);
    const tasks = current.window;
    await tasks.getByTestId("nav-tasks").click();
    const label = await tasks.getByTestId("claims-confirm-matching").textContent({ timeout: 15_000 });
    await tasks.getByTestId("claims-confirm-matching").click();
    const beforeYes = await tasks.getByTestId("review-count").textContent();
    shots.push(await evidence.screenshot(tasks, "confirm-matching-ask.png"));
    await tasks.getByTestId("claims-confirm-matching-yes").click();
    const oneLeft = await waitFor(async () => (await tasks.getByTestId("review-count").textContent()) === "1 個待確認");
    const leftCheck = await tasks.getByTestId("review-cards").getByTestId("review-quote").getAttribute("data-check");
    shots.push(await evidence.screenshot(tasks, "confirm-matching-done.png"));
    await current.app.close();

    await seedReader(readerDir);
    current = await launch(readerDir);
    const reader = current.window;
    await reader.getByTestId("open-pdf").setInputFiles(paperFile);
    const doubtful = reader.getByTestId("reader-claim").filter({ hasText: "找不到出處的論點。" });
    const flagged = await waitFor(async () => (await doubtful.getAttribute("data-marked")) === "no");
    const readerLabel = await reader.getByTestId("claims-confirm-matching").textContent();
    await reader.getByTestId("claims-confirm-matching").click();
    shots.push(await evidence.screenshot(reader, "confirm-matching-reader-ask.png"));
    await reader.getByTestId("claims-confirm-matching-yes").click();
    const twoConfirmed = await waitFor(async () => (await reader.locator('[data-testid="reader-claim"][data-state="verified"]').count()) === 2);
    const doubtfulState = await doubtful.getAttribute("data-state");
    shots.push(await evidence.screenshot(reader, "confirm-matching-reader-done.png"));

    return {
      checks: [
        { name: "任務 offers to confirm the three claims whose quote was found", pass: label === "確認引文相符的 3 則", actual: label },
        { name: "nothing is confirmed before the question is answered", pass: beforeYes === "4 個待確認", actual: beforeYes },
        { name: "confirming leaves only the claim whose quote was not found", pass: oneLeft && leftCheck === "not-found", actual: { oneLeft, leftCheck } },
        { name: "the reader offers only the two claims whose words are in the PDF", pass: flagged && readerLabel === "確認引文相符的 2 則", actual: { flagged, readerLabel } },
        { name: "in the reader, the claim marked 引文不符 still waits", pass: twoConfirmed && doubtfulState === "pending", actual: { twoConfirmed, doubtfulState } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(tasksDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(readerDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
