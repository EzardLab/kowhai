import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");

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
  const env = { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" };
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

export async function readingStatusFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-reading-"));
  const shots = [];
  let app;
  try {
    const launched = await launch(userDataDir);
    app = launched.app;
    const { window } = launched;
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const paper = window.getByTestId("library-row").filter({ hasText: "eight-page-paper" });
    const statusOf = () => paper.getByTestId("library-row-reading").getAttribute("data-reading");
    const onPage = (page) => waitFor(async () => (await window.getByTestId("reader-page").getAttribute("data-page")) === page, 30_000);

    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    const opened = await onPage("1");
    await window.getByTestId("nav-library").click();
    const reading = await waitFor(async () => (await statusOf()) === "reading");
    const marks = await window.getByTestId("library-row-reading").count();
    const rows = await window.getByTestId("library-row").count();

    await window.getByTestId("library-unread-filter").click();
    const hidden = await waitFor(async () => (await paper.count()) === 0);
    const unreadLeft = await window.getByTestId("library-row").count();
    shots.push(await evidence.screenshot(window, "reading-unread-filter.png"));
    await window.getByTestId("library-unread-filter").click();

    await paper.click();
    await window.getByTestId("paper-read").click();
    await onPage("1");
    for (let step = 0; step < 7; step += 1) {
      await reader.getByTitle("Next Page").click();
    }
    const lastPage = await onPage("8");
    await window.getByTestId("nav-library").click();
    const read = await waitFor(async () => (await statusOf()) === "read");
    shots.push(await evidence.screenshot(window, "reading-read.png"));

    await window.getByTestId("paper-reading-unread").click();
    const byHand = await waitFor(async () => (await statusOf()) === "unread");
    await window.getByTestId("reader-tab").filter({ hasText: "eight-page-paper" }).getByRole("tab").click();
    await reader.getByTitle("Previous Page").click();
    await reader.getByTitle("Next Page").click();
    await onPage("8");
    await window.getByTestId("nav-library").click();
    await new Promise((done) => setTimeout(done, 1_000));
    const kept = await statusOf();
    shots.push(await evidence.screenshot(window, "reading-set-by-hand.png"));

    return {
      checks: [
        { name: "opening the PDF in the reader marks it 閱讀中", pass: opened && reading, actual: { opened, status: await statusOf() } },
        { name: "every library row has a reading mark", pass: marks === rows && rows > 1, actual: { marks, rows } },
        { name: "只看未讀 hides the paper being read and keeps the unread ones", pass: hidden && unreadLeft > 0, actual: { hidden, unreadLeft } },
        { name: "reaching the last page marks the paper 已讀", pass: lastPage && read, actual: { lastPage, read } },
        { name: "the details set the status by hand", pass: byHand, actual: byHand },
        { name: "the last page again does not override the status set by hand", pass: kept === "unread", actual: kept },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
