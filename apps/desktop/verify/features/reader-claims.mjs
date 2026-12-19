import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { wideWindow } from "../wide-window.mjs";
import { selectedMarkText, zoteroMarks } from "../zotero-marks.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";
const lineOnPageOne = "Page one opens the paper.";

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
    const { writeClaimLibrary } = await server.ssrLoadModule(join(appDir, "e2e/seed-library.ts"));
    writeClaimLibrary(join(userDataDir, "library.kowhai"), { title: "Eight page paper", pdf: await readFile(paperFile) }, [
      { text: "第六頁的論點。", page: 5, exact: lineOnPageSix, confirmed: true },
      { text: "第一頁的論點。", page: 0, exact: lineOnPageOne, confirmed: false },
      { text: "找不到出處的論點。", page: 2, exact: "Words this paper never had.", confirmed: false },
      { text: "要改寫的論點。", page: 3, exact: "Words that are not here either.", confirmed: false },
    ]);
  } finally {
    await server.close();
  }
}

export async function readerClaimsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-reader-claims-"));
  const shots = [];
  let app;
  try {
    await seed(userDataDir);
    const env = { ...process.env };
    delete env["KOWHAI_SAMPLE_LIBRARY"];
    delete env["KOWHAI_SYNC_FOLDER"];
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
    await window.getByTestId("open-pdf").setInputFiles(paperFile);

    const cards = window.getByTestId("reader-claim");
    const listed = await waitFor(async () => (await cards.count()) === 4);
    const marked = await waitFor(async () => (await zoteroMarks(window)).length === 2);
    const marks = await zoteroMarks(window);
    const flagged = await waitFor(async () => (await cards.filter({ hasText: "找不到出處的論點。" }).getAttribute("data-marked")) === "no");
    const annotations = await window.getByTestId("annotation-event").count();
    shots.push(await evidence.screenshot(window, "reader-claims-listed.png"));

    await cards.filter({ hasText: "第六頁的論點。" }).getByTestId("reader-claim-go").click();
    const selected = await waitFor(async () => (await selectedMarkText(window)) === lineOnPageSix);
    const moved = await waitFor(async () => (await window.getByTestId("reader-page").getAttribute("data-page")) !== "1");
    shots.push(await evidence.screenshot(window, "reader-claims-selected.png"));

    const waiting = cards.filter({ hasText: "第一頁的論點。" });
    await waiting.getByTestId("reader-claim-confirm").click();
    const confirmed = await waitFor(async () => (await waiting.getAttribute("data-state")) === "verified" && (await waiting.getByTestId("reader-claim-quote").count()) === 1);

    await cards.filter({ hasText: "要改寫的論點。" }).getByTestId("reader-claim-edit").click();
    await window.getByTestId("reader-claim-edit-text").fill("改寫後的論點。");
    shots.push(await evidence.screenshot(window, "reader-claims-editing.png"));
    await window.getByTestId("reader-claim-edit-save").click();
    const edited = await waitFor(async () => (await cards.filter({ hasText: "改寫後的論點。" }).getAttribute("data-state")) === "verified");

    await cards.filter({ hasText: "找不到出處的論點。" }).getByTestId("reader-claim-reject").click();
    await window.getByTestId("reader-claim-reject-quick").first().click();
    const rejected = await waitFor(async () => (await cards.count()) === 3 && (await cards.filter({ hasText: "找不到出處的論點。" }).count()) === 0);
    const errors = (await window.getByTestId("reader-error").count()) + (await window.getByTestId("reader-claim-error").count());
    shots.push(await evidence.screenshot(window, "reader-claims-reviewed.png"));

    return {
      checks: [
        { name: "the panel lists the paper's four AI claims", pass: listed },
        {
          name: "the two claims whose words are in the PDF are marked there, the waiting one as 待確認",
          pass: marked && marks.some((mark) => mark.text === lineOnPageOne && mark.comment.startsWith("待確認：")) && marks.some((mark) => mark.text === lineOnPageSix),
          actual: marks,
        },
        { name: "the claim whose words are not in the PDF says 引文不符", pass: flagged },
        { name: "claims are not listed as the person's annotations", pass: annotations === 0, actual: annotations },
        { name: "前往 goes to the claim's page and selects its mark", pass: selected && moved, actual: { selected, moved } },
        { name: "確認 on a waiting claim confirms it and offers 引用到筆記", pass: confirmed },
        { name: "編輯 then 改好並確認 confirms the claim with the new words", pass: edited },
        { name: "退回 with a ready-made reason takes the claim off the list", pass: rejected },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
