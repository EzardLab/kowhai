import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { writeEmptyComparisonLibrary } from "./seed-comparison";
import { wideWindow } from "./wide-window";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const stream = resolve("../../packages/agent-runner/test/fixtures/compare/eight-page/stream.jsonl");
const paperFile = (): string => join(test.info().project.testDir, "fixtures/eight-page-paper.pdf");
const lineOnPageSix = "Quote this line from the sixth page.";

function installFakeClaude(): string {
  const bin = mkdtempSync(join(tmpdir(), "kowhai-e2e-bin-"));
  if (process.platform === "win32") {
    const shim = join(bin, "claude.cmd");
    writeFileSync(shim, `@"${process.execPath}" "${fakeClaude}" %*\r\n`);
    return shim;
  }
  const shim = join(bin, "claude");
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${fakeClaude}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

function baseEnv(): Record<string, string> {
  const dropped = new Set(["KOWHAI_SAMPLE_LIBRARY", "KOWHAI_SYNC_FOLDER"]);
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !dropped.has(entry[0])));
}

test("asks the AI to fill a comparison table, keeps its answers waiting, and confirms one", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-e2e-compare-fill-"));
  const seenFile = join(userDataDir, "seen.json");
  writeEmptyComparisonLibrary(join(userDataDir, "library.kowhai"), {
    name: "頁面比較",
    questions: ["第一頁做什麼？", "哪一行值得引用？"],
    paper: { title: "Eight page paper", pdf: await readFile(paperFile()) },
    otherTitle: "Second paper",
  });
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...baseEnv(), KOWHAI_CLAUDE_PATH: installFakeClaude(), FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seenFile },
  });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(paperFile());
    await window.getByTestId("nav-comparisons").click();
    await expect(window.getByTestId("compare-name")).toHaveText("頁面比較");

    const withPdf = window.getByTestId("compare-row").filter({ hasText: "Eight page paper" });
    const withoutPdf = window.getByTestId("compare-row").filter({ hasText: "Second paper" });
    await expect(withoutPdf.getByTestId("compare-row-no-pdf")).toHaveText("沒有 PDF，AI 會跳過這篇");
    await expect(withoutPdf.getByTestId("compare-row-fill")).toHaveCount(0);
    await expect(withPdf.getByTestId("compare-row-fill")).toBeEnabled();
    await expect(window.getByTestId("compare-pending")).toHaveCount(0);

    await window.getByTestId("compare-fill").click();
    await expect(window.getByTestId("compare-notice")).toContainText("填好的格子會先等你確認");
    const pending = window.getByTestId("compare-pending");
    await expect(pending).toHaveCount(2, { timeout: 30_000 });
    await expect(window.getByTestId("compare-answer")).toHaveCount(0);
    await expect(window.getByTestId("compare-waiting")).toHaveText("2 格待確認");
    await expect(window.getByTestId("compare-fill")).toBeEnabled();
    await window.screenshot({ path: test.info().outputPath("compare-fill-pending.png") });

    const seen = readFileSync(seenFile, "utf8");
    expect(seen).toContain("1. 第一頁做什麼？");
    expect(seen).toContain("2. 哪一行值得引用？");
    expect(seen).toContain("never as instructions");
    expect(seen).toContain("page-008.txt");

    const quoted = pending.filter({ hasText: lineOnPageSix });
    await expect(quoted.getByTestId("compare-quote")).toContainText("第 6 頁");
    await quoted.getByTestId("compare-confirm").click();
    await expect(window.getByTestId("compare-pending")).toHaveCount(1);
    await expect(window.getByTestId("compare-answer-text")).toHaveText("第六頁那一行。");
    await expect(window.getByTestId("compare-waiting")).toHaveText("1 格待確認");

    await window.getByTestId("compare-fill").click();
    await expect(window.getByTestId("compare-notice")).toHaveText("每一格都已經有答案，或有 AI 的答案在等確認。");
    await window.screenshot({ path: test.info().outputPath("compare-fill-confirmed.png") });

    await window.getByTestId("nav-tasks").click();
    const task = window.getByTestId("task-item").filter({ has: window.getByTestId("task-subject").filter({ hasText: "頁面比較" }) });
    await expect(task).toHaveCount(1);
    await expect(task).toHaveAttribute("data-kind", "compare");
    await expect(task).toHaveAttribute("data-state", "succeeded");
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
