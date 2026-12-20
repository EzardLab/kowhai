import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";

async function loadSeed() {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const module = await server.ssrLoadModule(join(appDir, "e2e/seed-comparison.ts"));
    return module.writeComparisonLibrary;
  } finally {
    await server.close();
  }
}

async function launch(userDataDir, extraEnv) {
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env: { ...env, ...extraEnv } });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function visible(locator, timeout = 10_000) {
  return locator.waitFor({ state: "visible", timeout }).then(
    () => true,
    () => false,
  );
}

async function waitFor(probe, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function buildTable({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-comparisons-"));
  const exportDir = await mkdtemp(join(tmpdir(), "kowhai-verify-comparisons-out-"));
  const { app, window } = await launch(userDataDir, { KOWHAI_SAMPLE_LIBRARY: "1", KOWHAI_COMPARISON_EXPORT_FOLDER: exportDir });
  try {
    await window.getByTestId("nav-comparisons").click();
    const emptyShown = await visible(window.getByTestId("compare-empty"));
    const emptyShot = await evidence.screenshot(window, "comparisons-empty.png");
    await window.getByTestId("compare-new-name").fill("反應器模型");
    await window.getByTestId("compare-create").click();
    const created = await visible(window.getByTestId("compare-name").filter({ hasText: "反應器模型" }));

    await window.getByTestId("compare-add-papers").click();
    await visible(window.getByTestId("compare-paper-option").first());
    const offered = await window.getByTestId("compare-paper-option").count();
    await window.getByTestId("compare-paper-search").fill("coolant");
    const narrowed = (await waitFor(async () => (await window.getByTestId("compare-paper-option").count()) === 1)) ? 1 : await window.getByTestId("compare-paper-option").count();
    await window.getByTestId("compare-paper-search").fill("");
    await window.getByTestId("compare-paper-all").click();
    const pickerShot = await evidence.screenshot(window, "comparisons-add-papers.png");
    await window.getByTestId("compare-paper-add").click();
    const rowsAdded = await waitFor(async () => (await window.getByTestId("compare-row").count()) === 2);

    for (const text of ["方法", "誤差多少？"]) {
      await window.getByTestId("compare-question-input").fill(text);
      await window.getByTestId("compare-question-add").click();
    }
    await waitFor(async () => (await window.getByTestId("compare-question-text").count()) === 2);
    const first = window.getByTestId("compare-question").first();
    await first.getByTestId("compare-question-edit").click();
    await first.getByTestId("compare-question-rewrite").fill("用什麼方法？");
    await first.getByTestId("compare-question-save").click();
    await waitFor(async () => (await window.getByTestId("compare-question-text").allTextContents()).join("|") === "誤差多少？|用什麼方法？");
    const questions = await window.getByTestId("compare-question-text").allTextContents();
    const cells = await window.getByTestId("compare-cell").count();
    const tableShot = await evidence.screenshot(window, "comparisons-table.png");

    await window.getByTestId("compare-rename").click();
    await window.getByTestId("compare-rename-input").fill("反應器模型比較");
    await window.getByTestId("compare-rename-save").click();
    const renamed = await visible(window.getByTestId("compare-table-item").filter({ hasText: "反應器模型比較" }));

    await window.getByTestId("compare-export-csv").click();
    await visible(window.getByTestId("compare-notice").filter({ hasText: ".csv" }));
    const csv = await readFile(join(exportDir, "反應器模型比較.csv"), "utf8").catch(() => "");
    await window.getByTestId("compare-export-md").click();
    await visible(window.getByTestId("compare-notice").filter({ hasText: ".md" }));
    const markdown = await readFile(join(exportDir, "反應器模型比較.md"), "utf8").catch(() => "");

    const firstRow = window.getByTestId("compare-row").first();
    await firstRow.getByTestId("compare-row-remove").click();
    const asksFirst = (await visible(firstRow.getByTestId("compare-row-remove-confirm"))) && (await window.getByTestId("compare-row").count()) === 2;
    const askShot = await evidence.screenshot(window, "comparisons-remove-row-ask.png");
    await firstRow.getByTestId("compare-row-remove-confirm").click();
    const rowRemoved = await waitFor(async () => (await window.getByTestId("compare-row").count()) === 1);
    await window.getByTestId("compare-remove").click();
    await window.getByTestId("compare-remove-confirm").click();
    const tableRemoved = await visible(window.getByTestId("compare-empty"));

    return {
      checks: [
        { name: "比較表 opens from the icon rail on an empty state", pass: emptyShown, actual: emptyShown },
        { name: "a named table is created and shown", pass: created, actual: created },
        { name: "加入論文 offers the library's papers and a search narrows them", pass: offered === 2 && narrowed === 1, actual: { offered, narrowed } },
        { name: "全選 then 加入 puts both papers in as rows", pass: rowsAdded, actual: rowsAdded },
        { name: "questions become columns; rewriting one makes a new column at the end", pass: questions.join("|") === "誤差多少？|用什麼方法？" && cells === 4, actual: { questions, cells } },
        { name: "renaming shows in the list of tables", pass: renamed, actual: renamed },
        { name: "匯出 CSV writes a UTF-8 CSV with the questions as headers", pass: csv.startsWith("\uFEFF論文,誤差多少？,用什麼方法？\r\n"), actual: csv.slice(0, 80) },
        { name: "匯出 Markdown writes a Markdown table", pass: markdown.includes("| 論文 | 誤差多少？ | 用什麼方法？ |"), actual: markdown.slice(0, 120) },
        { name: "移出 asks first, then takes a paper out; 刪除比較表 removes the table", pass: asksFirst && rowRemoved && tableRemoved, actual: { asksFirst, rowRemoved, tableRemoved } },
      ],
      screenshots: [emptyShot, pickerShot, tableShot, askShot],
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => undefined);
    await rm(exportDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function reviewCells({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-comparison-cells-"));
  const writeComparisonLibrary = await loadSeed();
  writeComparisonLibrary(join(userDataDir, "library.kowhai"), {
    name: "方法比較",
    question: "用什麼方法？",
    paper: { title: "Eight page paper", pdf: await readFile(paperFile) },
    otherTitle: "Second paper",
    cells: [
      { text: "第六頁說明的方法", page: 5, exact: lineOnPageSix },
      { text: "猜錯的方法", page: 0, exact: "Page one opens the paper." },
    ],
  });
  const { app, window } = await launch(userDataDir, {});
  try {
    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    await window.getByTestId("nav-comparisons").click();
    const pending = window.getByTestId("compare-pending");
    await visible(pending.first());
    const waitingText = await window.getByTestId("compare-waiting").textContent();
    const pendingCount = await pending.count();
    const pageText = await pending.filter({ hasText: lineOnPageSix }).getByTestId("compare-quote").textContent();
    const pendingShot = await evidence.screenshot(window, "comparisons-pending.png");

    const wrong = pending.filter({ hasText: "Page one opens the paper." });
    await wrong.getByTestId("compare-reject").click();
    const rejectShot = await evidence.screenshot(window, "comparisons-reject.png");
    await wrong.getByTestId("compare-reject-quick").first().click();
    const rejected = await waitFor(async () => (await pending.count()) === 1);

    const right = pending.filter({ hasText: lineOnPageSix });
    await right.getByTestId("compare-edit").click();
    await right.getByTestId("compare-edit-text").fill("第六頁：引用這一行");
    await right.getByTestId("compare-edit-save").click();
    const answer = window.getByTestId("compare-answer");
    const confirmed = await visible(answer);
    const answerText = confirmed ? await answer.getByTestId("compare-answer-text").textContent() : null;
    const original = confirmed ? await answer.getByTestId("compare-original").textContent() : null;
    const noneWaiting = (await window.getByTestId("compare-waiting").count()) === 0;
    const answerShot = await evidence.screenshot(window, "comparisons-confirmed.png");

    await answer.getByTestId("compare-quote").click();
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const line = reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: lineOnPageSix }).first();
    const opened = await waitFor(
      () =>
        line.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const view = element.ownerDocument.defaultView;
          return view !== null && box.bottom > 0 && box.top < view.innerHeight;
        }),
      30_000,
    );
    const readerShot = await evidence.screenshot(window, "comparisons-quote-page.png");

    return {
      checks: [
        { name: "the list shows how many agent answers wait", pass: waitingText === "2 格待確認", actual: waitingText },
        { name: "each pending answer shows its quote and page", pass: pendingCount === 2 && pageText?.includes("第 6 頁") === true, actual: { pendingCount, pageText } },
        { name: "拒絕 with a ready reason removes the answer", pass: rejected, actual: rejected },
        {
          name: "編輯 then 改好並確認 confirms the edited answer and keeps the agent's text",
          pass: answerText === "第六頁：引用這一行" && original === "AI 原本寫：第六頁說明的方法" && noneWaiting,
          actual: { answerText, original, noneWaiting },
        },
        { name: "clicking the quote opens the PDF at its page", pass: opened, actual: opened },
      ],
      screenshots: [pendingShot, rejectShot, answerShot, readerShot],
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => undefined);
  }
}

export async function comparisonsFeature({ evidence }) {
  const built = await buildTable({ evidence });
  const reviewed = await reviewCells({ evidence });
  return { checks: [...built.checks, ...reviewed.checks], screenshots: [...built.screenshots, ...reviewed.screenshots] };
}
