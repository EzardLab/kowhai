import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

const fakeClaude = resolve("../../packages/agent-runner/test/fake-claude.mjs");
const stream = resolve("../../packages/agent-runner/test/fixtures/claims/synthetic-loop-twin/stream.jsonl");
const fixture = (name: string) => join(test.info().project.testDir, "fixtures", name);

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

test("asks the AI for a paper's claims from the library, and they wait in 任務", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-e2e-claims-"));
  const seenFile = join(userDataDir, "seen.json");
  const app = await electron.launch({
    args: [".", `--user-data-dir=${userDataDir}`],
    env: { ...baseEnv(), KOWHAI_CLAUDE_PATH: installFakeClaude(), FAKE_CLAUDE_MODE: "replay", FAKE_CLAUDE_REPLAY: stream, FAKE_CLAUDE_SEEN_FILE: seenFile },
  });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(fixture("eight-page-paper.pdf"));
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    await expect(reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });

    await window.getByTestId("nav-library").click();
    await window.getByTestId("library-row").first().click();
    await expect(window.getByTestId("paper-pdf")).toHaveText("有 PDF");
    const extract = window.getByTestId("paper-extract-claims");
    await expect(extract).toBeEnabled();
    await extract.click();

    const report = window.getByTestId("paper-claims-report");
    await expect(report).toHaveAttribute("data-ok", "true", { timeout: 30_000 });
    await expect(report).toContainText("AI 提出 7 則論點，等你在「任務」確認。");
    await expect(window.getByTestId("paper-extract-claims")).toBeEnabled();

    const seen = readFileSync(seenFile, "utf8");
    expect(seen).toContain("List the paper's main claims");
    expect(seen).toContain("page-008.txt");
    expect(seen).not.toContain("page-009.txt");

    await window.getByTestId("paper-claims-review").click();
    await expect(window.getByTestId("tasks-screen")).toBeVisible();
    await expect(window.getByTestId("review-claim")).toHaveCount(7);
    await expect(window.getByTestId("review-count")).toHaveText("7 個待確認");

    await window.locator('[data-testid="tasks-filter"][data-filter="all"]').click();
    await window.getByTestId("task-review").click();
    await expect(window.getByTestId("review-claim")).toHaveCount(7);
  } finally {
    await app.close();
  }
});
