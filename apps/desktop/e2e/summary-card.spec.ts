import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const stream = resolve("../../packages/agent-runner/test/fixtures/summary/eight-page/stream.jsonl");
const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);
const written = "The paper opens with a short first page. Its middle pages only keep the reader busy. The sixth page holds the one line worth quoting.";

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
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

test("asks the AI for a summary in the reader, confirms it with an edit in 任務, and shows it plainly in the library", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-e2e-summary-"));
  const seenFile = join(userDataDir, "seen.json");
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...baseEnv(), KOWHAI_CLAUDE_PATH: installFakeClaude(), FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seenFile },
  });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));

    const inReader = window.getByTestId("reader-summary");
    await expect(inReader).toHaveAttribute("data-state", "none", { timeout: 30_000 });
    await inReader.getByTestId("summary-write").click();
    await expect(inReader.getByTestId("summary-report")).toHaveAttribute("data-ok", "true", { timeout: 30_000 });
    await expect(inReader.getByTestId("summary-report")).toHaveText("AI 寫好摘要了，等你確認。");
    await expect(inReader).toHaveAttribute("data-state", "pending");
    await expect(inReader.getByTestId("summary-text")).toHaveText(written);
    await expect(inReader).toContainText("待確認");
    await window.screenshot({ path: test.info().outputPath("summary-reader-pending.png") });

    const seen = readFileSync(seenFile, "utf8");
    expect(seen).toContain("Summarize the paper in three sentences");
    expect(seen).toContain("page-008.txt");

    await expect(window.getByTestId("nav-count-tasks")).toHaveText("1");
    await window.getByTestId("nav-tasks").click();
    const tab = window.getByTestId("review-tab-summaries");
    await expect(tab).toContainText("1");
    await tab.click();
    const waiting = window.getByTestId("waiting-summary");
    await expect(waiting).toHaveCount(1);
    await waiting.getByTestId("summary-edit").click();
    await waiting.getByTestId("summary-edit-text").fill("A short test paper whose sixth page holds the one line worth quoting.");
    await waiting.getByTestId("summary-edit-save").click();
    await expect(window.getByTestId("waiting-summaries-empty")).toBeVisible();
    await expect(window.getByTestId("nav-count-tasks")).toHaveCount(0);

    await window.getByTestId("nav-library").click();
    await window.getByTestId("library-row").first().click();
    const inLibrary = window.getByTestId("paper-summary");
    await expect(inLibrary).toHaveAttribute("data-state", "confirmed");
    await expect(inLibrary.getByTestId("summary-text")).toHaveText("A short test paper whose sixth page holds the one line worth quoting.");
    await expect(inLibrary).toContainText("你改寫過");
    await expect(inLibrary.getByTestId("summary-confirm")).toHaveCount(0);
    await window.screenshot({ path: test.info().outputPath("summary-library-confirmed.png") });
  } finally {
    await app.close();
  }
});
