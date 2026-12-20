import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { writeRelatedLibrary } from "./seed-library";
import { wideWindow } from "./wide-window";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const stream = resolve("../../packages/agent-runner/test/fixtures/find-papers/synthetic-loop-twin.jsonl");
const recordings = resolve("e2e/fixtures/find-papers-lookup.json");
const source = { title: "Sensor validation for reactor monitoring", doi: "10.5555/kowhai.synthetic.3", abstract: "We check reactor sensors against a running model." };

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
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== "KOWHAI_SAMPLE_LIBRARY" && entry[0] !== "KOWHAI_SYNC_FOLDER"),
  );
}

test("finds papers related to one paper from its details, and they wait in 任務 naming that paper", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-e2e-related-"));
  const seenFile = join(userDataDir, "seen.json");
  writeRelatedLibrary(join(userDataDir, "library.kowhai"), source);
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: {
      ...baseEnv(),
      KOWHAI_CLAUDE_PATH: installFakeClaude(),
      KOWHAI_LOOKUP_RECORDINGS: recordings,
      FAKE_CLAUDE_MODE: "replay",
      FAKE_CLAUDE_REPLAY: stream,
      FAKE_CLAUDE_SEEN_FILE: seenFile,
    },
  });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-library").click();
    await window.getByTestId("library-row").filter({ hasText: source.title }).click();
    const button = window.getByTestId("paper-find-related");
    await expect(button).toHaveText("找相關論文");
    await button.click();

    const report = window.getByTestId("paper-related-report");
    await expect(report).toHaveAttribute("data-ok", "true", { timeout: 30_000 });
    await expect(report).toHaveText("AI 找到 7 篇相關論文：2 篇新的等你在「任務」確認，1 篇已在書庫。");
    await expect(window.getByTestId("paper-related-in-library")).toHaveCount(1);
    await expect(window.getByTestId("paper-related-in-library")).toContainText(source.title);
    await expect(window.getByTestId("paper-find-related")).toBeEnabled();
    await window.screenshot({ path: test.info().outputPath("related-papers-report.png") });

    const seen = readFileSync(seenFile, "utf8");
    expect(seen).toContain(`Title: ${source.title}`);
    expect(seen).toContain("Authors: Erik Lindqvist");
    expect(seen).toContain(source.abstract);
    expect(seen).toContain("close competitors");

    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("review-tab-found").click();
    const cards = window.getByTestId("find-candidate");
    await expect(cards).toHaveCount(2);
    await expect(window.getByTestId("find-candidate-source")).toHaveCount(2);
    for (const line of await window.getByTestId("find-candidate-source").allTextContents()) {
      expect(line).toBe(`與「${source.title}」相關`);
    }
    await window.screenshot({ path: test.info().outputPath("related-papers-tasks.png") });

    await window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
    await expect(window.locator('[data-testid="task-item"][data-kind="find-papers"]').getByTestId("task-subject")).toHaveText(`相關論文：${source.title}`);
  } finally {
    await app.close();
  }
});
