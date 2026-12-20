import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { writeComparisonLibrary } from "./seed-comparison";
import { wideWindow } from "./wide-window";

const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";

async function launch(userDataDir: string, env: Readonly<Record<string, string>>): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const dropped = new Set(["KOWHAI_SAMPLE_LIBRARY", "KOWHAI_SYNC_FOLDER"]);
  const base = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !dropped.has(entry[0])),
  );
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env: { ...base, ...env } });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await expect(window.getByTestId("app-root")).toBeVisible();
  return { app, window };
}

test("builds a comparison table from library papers, rewrites a question and exports it", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-comparisons-"));
  const exportDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-comparisons-out-"));
  const { app, window } = await launch(userDataDir, { KOWHAI_SAMPLE_LIBRARY: "1", KOWHAI_COMPARISON_EXPORT_FOLDER: exportDir });
  try {
    await window.getByTestId("nav-comparisons").click();
    await expect(window.getByTestId("compare-empty")).toBeVisible();
    await window.getByTestId("compare-new-name").fill("反應器模型");
    await window.getByTestId("compare-create").click();
    await expect(window.getByTestId("compare-name")).toHaveText("反應器模型");
    await expect(window.getByTestId("compare-hint")).toHaveText("先加入要比較的論文。");

    await window.getByTestId("compare-add-papers").click();
    await expect(window.getByTestId("compare-paper-option")).toHaveCount(2);
    await window.getByTestId("compare-paper-search").fill("coolant");
    await expect(window.getByTestId("compare-paper-option")).toHaveCount(1);
    await window.getByTestId("compare-paper-search").fill("");
    await window.getByTestId("compare-paper-all").click();
    await window.getByTestId("compare-paper-add").click();
    await expect(window.getByTestId("compare-row")).toHaveCount(2);

    await window.getByTestId("compare-question-input").fill("方法");
    await window.getByTestId("compare-question-add").click();
    await window.getByTestId("compare-question-input").fill("誤差多少？");
    await window.getByTestId("compare-question-add").click();
    await expect(window.getByTestId("compare-question-text")).toHaveText(["方法", "誤差多少？"]);
    await expect(window.getByTestId("compare-cell")).toHaveCount(4);

    const first = window.getByTestId("compare-question").first();
    await first.getByTestId("compare-question-edit").click();
    await first.getByTestId("compare-question-rewrite").fill("用什麼方法？");
    await first.getByTestId("compare-question-save").click();
    await expect(window.getByTestId("compare-question-text")).toHaveText(["誤差多少？", "用什麼方法？"]);

    await window.getByTestId("compare-rename").click();
    await window.getByTestId("compare-rename-input").fill("反應器模型比較");
    await window.getByTestId("compare-rename-save").click();
    await expect(window.getByTestId("compare-table-item")).toContainText("反應器模型比較");
    await expect(window.getByTestId("compare-table-item")).toContainText("2 篇 · 2 個問題");

    await window.getByTestId("compare-export-csv").click();
    await expect(window.getByTestId("compare-notice")).toContainText("反應器模型比較.csv");
    const csv = await readFile(join(exportDir, "反應器模型比較.csv"), "utf8");
    expect(csv.split("\r\n")[0]).toBe("\uFEFF論文,誤差多少？,用什麼方法？");
    await window.getByTestId("compare-export-md").click();
    await expect(window.getByTestId("compare-notice")).toContainText("反應器模型比較.md");
    const markdown = await readFile(join(exportDir, "反應器模型比較.md"), "utf8");
    expect(markdown).toContain("| 論文 | 誤差多少？ | 用什麼方法？ |");

    const firstRow = window.getByTestId("compare-row").first();
    await firstRow.getByTestId("compare-row-remove").click();
    await expect(window.getByTestId("compare-row")).toHaveCount(2);
    await firstRow.getByTestId("compare-row-remove-cancel").click();
    await expect(firstRow.getByTestId("compare-row-remove-confirm")).toHaveCount(0);
    await firstRow.getByTestId("compare-row-remove").click();
    await firstRow.getByTestId("compare-row-remove-confirm").click();
    await expect(window.getByTestId("compare-row")).toHaveCount(1);

    const firstQuestion = window.getByTestId("compare-question").first();
    await firstQuestion.getByTestId("compare-question-remove").click();
    await expect(window.getByTestId("compare-question-text")).toHaveText(["誤差多少？", "用什麼方法？"]);
    await firstQuestion.getByTestId("compare-question-remove-confirm").click();
    await expect(window.getByTestId("compare-question-text")).toHaveText(["用什麼方法？"]);

    await window.getByTestId("compare-remove").click();
    await window.getByTestId("compare-remove-confirm").click();
    await expect(window.getByTestId("compare-empty")).toBeVisible();
    await expect(window.getByTestId("compare-table-item")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(exportDir, { recursive: true, force: true });
  }
});

test("confirms an edited agent answer, rejects another and opens the quote's page in the PDF", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-comparisons-cells-"));
  writeComparisonLibrary(join(userDataDir, "library.kowhai"), {
    name: "方法比較",
    question: "用什麼方法？",
    paper: { title: "Eight page paper", pdf: await readFile(paperFile()) },
    otherTitle: "Second paper",
    cells: [
      { text: "第六頁說明的方法", page: 5, exact: lineOnPageSix },
      { text: "猜錯的方法", page: 0, exact: "Page one opens the paper." },
    ],
  });
  const { app, window } = await launch(userDataDir, {});
  try {
    await window.getByTestId("open-pdf").setInputFiles(paperFile());
    await window.getByTestId("nav-comparisons").click();
    await expect(window.getByTestId("compare-waiting")).toHaveText("2 格待確認");
    const pending = window.getByTestId("compare-pending");
    await expect(pending).toHaveCount(2);
    const right = pending.filter({ hasText: lineOnPageSix });
    const wrong = pending.filter({ hasText: "Page one opens the paper." });
    await expect(right.getByTestId("compare-quote")).toContainText("第 6 頁");

    await wrong.getByTestId("compare-reject").click();
    await wrong.getByTestId("compare-reject-quick").first().click();
    await expect(pending).toHaveCount(1);

    await right.getByTestId("compare-edit").click();
    await right.getByTestId("compare-edit-text").fill("第六頁：引用這一行");
    await right.getByTestId("compare-edit-save").click();
    await expect(window.getByTestId("compare-pending")).toHaveCount(0);
    const answer = window.getByTestId("compare-answer");
    await expect(answer.getByTestId("compare-answer-text")).toHaveText("第六頁：引用這一行");
    await expect(answer.getByTestId("compare-original")).toHaveText("AI 原本寫：第六頁說明的方法");
    await expect(window.getByTestId("compare-waiting")).toHaveCount(0);

    await answer.getByTestId("compare-quote").click();
    await expect(window.getByTestId("reader-screen")).toBeVisible();
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const line = reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: lineOnPageSix }).first();
    await expect(line).toBeInViewport({ timeout: 30_000 });
    await window.screenshot({ path: test.info().outputPath("comparison-quote.png") });
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("after deleting the oldest table, shows the next one instead of the empty state", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-comparisons-two-"));
  const { app, window } = await launch(userDataDir, {});
  try {
    await window.getByTestId("nav-comparisons").click();
    for (const name of ["第一張", "第二張"]) {
      await window.getByTestId("compare-new-name").fill(name);
      await window.getByTestId("compare-create").click();
      await expect(window.getByTestId("compare-name")).toHaveText(name);
    }
    await window.getByTestId("compare-table-item").filter({ hasText: "第一張" }).click();
    await expect(window.getByTestId("compare-name")).toHaveText("第一張");
    await window.getByTestId("compare-remove").click();
    await window.getByTestId("compare-remove-confirm").click();
    await expect(window.getByTestId("compare-table-item")).toHaveCount(1);
    await expect(window.getByTestId("compare-name")).toHaveText("第二張");
    await expect(window.getByTestId("compare-empty")).toHaveCount(0);
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("keeps the error from a failed confirm on screen after the table reloads", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-comparisons-error-"));
  writeComparisonLibrary(join(userDataDir, "library.kowhai"), {
    name: "方法比較",
    question: "用什麼方法？",
    paper: { title: "Eight page paper", pdf: await readFile(paperFile()) },
    otherTitle: "Second paper",
    cells: [{ text: "第六頁說明的方法", page: 5, exact: lineOnPageSix }],
  });
  const { app, window } = await launch(userDataDir, {});
  try {
    await window.getByTestId("nav-comparisons").click();
    const pending = window.getByTestId("compare-pending");
    await expect(pending).toHaveCount(1);
    const cellId = (await pending.getAttribute("data-cell-id")) ?? "";
    await window.evaluate(`(async () => {
      const id = ${JSON.stringify(cellId)};
      const rejected = await window.kowhai.comparisons.change({ kind: "reject", cellId: id, reason: "別處已處理" });
      if (!rejected.ok) {
        throw new Error(rejected.message);
      }
      const confirm = document.querySelector('[data-cell-id="' + id + '"] [data-testid="compare-confirm"]');
      if (confirm === null) {
        throw new Error("The confirm button was already gone");
      }
      confirm.click();
    })()`);
    await expect(pending).toHaveCount(0);
    await expect(window.getByTestId("compare-error")).toHaveText("這一格已經處理過，或已不存在。");
    await window.waitForTimeout(500);
    await expect(window.getByTestId("compare-error")).toHaveText("這一格已經處理過，或已不存在。");
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
