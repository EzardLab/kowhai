import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { fakeAgentEnv, isProcessRunning } from "./fixtures/fake-agent-shims.mjs";

async function launch(env: Record<string, string>): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
  const inherited = Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const app = await electron.launch({
    args: [".", `--user-data-dir=${mkdtempSync(join(tmpdir(), "kowhai-agent-panel-"))}`],
    env: { ...Object.fromEntries(inherited), ...env },
  });
  const window = await app.firstWindow();
  await window.getByTestId("agent-panel-toggle").click();
  await expect(window.getByTestId("agent-panel-empty")).toBeVisible();
  return { app, window };
}

function fakeAgents(): Record<string, string> {
  return fakeAgentEnv(mkdtempSync(join(tmpdir(), "kowhai agent bin-")), resolve("e2e/fixtures/fake-agent-cli.mjs"));
}

function screen(window: Page) {
  return window.locator('[data-testid="agent-terminal"]:not([hidden]) .xterm-rows');
}

async function say(window: Page, text: string): Promise<void> {
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

async function shownPid(window: Page): Promise<number> {
  await expect(screen(window)).toContainText(/pid=\d+\./);
  const pid = /pid=(\d+)\./.exec((await screen(window).textContent()) ?? "")?.[1];
  return Number(pid);
}

test("talks to Claude and Codex side by side and keeps the talk while the panel is hidden", async () => {
  const { app, window } = await launch({ ...fakeAgents(), ANTHROPIC_API_KEY: "must-not-reach-the-agent" });
  await window.getByTestId("agent-new-claude").click();
  await expect(screen(window)).toContainText("claude ready");
  await expect(screen(window)).toContainText("tty=true");
  await expect(screen(window)).toContainText("apikey=none");
  await say(window, "hello paper");
  await expect(screen(window)).toContainText("claude heard [hello paper]");

  await window.getByTestId("agent-new-codex").click();
  await expect(screen(window)).toContainText("codex ready");
  await say(window, "second opinion");
  await expect(screen(window)).toContainText("codex heard [second opinion]");
  await expect(window.getByTestId("agent-tab")).toHaveText(["Claude", "Codex"]);

  await window.getByTestId("agent-tab").first().click();
  await window.getByTestId("agent-panel-hide").click();
  await expect(window.getByTestId("agent-panel")).toBeHidden();
  await window.getByTestId("nav-reader").click();
  await window.getByTestId("agent-panel-toggle").click();
  await expect(screen(window)).toContainText("claude heard [hello paper]");
  await say(window, "still here");
  await expect(screen(window)).toContainText("claude heard [still here]");
  await app.close();
});

test("tells the agent when the panel changes size", async () => {
  const { app, window } = await launch(fakeAgents());
  const resize = (width: number) =>
    app.evaluate(({ BrowserWindow }, next) => {
      BrowserWindow.getAllWindows()[0]?.setSize(next, 800);
    }, width);
  await resize(1000);
  await window.getByTestId("agent-new-claude").click();
  await expect(screen(window)).toContainText("claude ready");
  await say(window, "size");
  await expect(screen(window)).toContainText(/size=\d+x\d+\./);
  const first = /size=(\d+x\d+)\./.exec((await screen(window).textContent()) ?? "")?.[1] ?? "";
  await resize(1300);
  await expect(async () => {
    await say(window, "size");
    const sizes = [...((await screen(window).textContent()) ?? "").matchAll(/size=(\d+x\d+)\./g)].map((match) => match[1]);
    expect(sizes.at(-1)).not.toBe(first);
  }).toPass({ timeout: 10_000 });
  await app.close();
});

test("pastes text with the keyboard", async () => {
  const { app, window } = await launch(fakeAgents());
  await window.getByTestId("agent-new-claude").click();
  await expect(screen(window)).toContainText("claude ready");
  const before = await app.evaluate(async ({ clipboard }) => {
    const text = await clipboard.readText();
    await clipboard.writeText("貼上的引文");
    return text;
  });
  try {
    await window.keyboard.press("ControlOrMeta+V");
    await window.keyboard.press("Enter");
    await expect(screen(window)).toContainText("claude heard [貼上的引文]");
  } finally {
    await app.evaluate(async ({ clipboard }, text) => {
      await clipboard.writeText(text);
    }, before);
  }
  await app.close();
});

test("says when a talk ended, starts it again, and stops the agent when its tab closes", async () => {
  const { app, window } = await launch(fakeAgents());
  await window.getByTestId("agent-new-claude").click();
  await expect(screen(window)).toContainText("claude ready");
  await say(window, "exit 3");
  await expect(window.getByTestId("agent-terminal-over")).toContainText("對話已結束（代碼 3）。");
  await window.getByTestId("agent-terminal-restart").click();
  const pid = await shownPid(window);
  expect(isProcessRunning(pid)).toBe(true);
  await window.getByTestId("agent-tab-close").click();
  await expect(window.getByTestId("agent-panel-empty")).toBeVisible();
  await expect.poll(() => isProcessRunning(pid), { timeout: 10_000 }).toBe(false);
  await app.close();
});

test("stops the agents when the window reloads and when the app quits", async () => {
  const { app, window } = await launch(fakeAgents());
  await window.getByTestId("agent-new-claude").click();
  const beforeReload = await shownPid(window);
  await window.reload();
  await expect.poll(() => isProcessRunning(beforeReload), { timeout: 10_000 }).toBe(false);
  await window.getByTestId("agent-panel-toggle").click();
  await window.getByTestId("agent-new-codex").click();
  const beforeQuit = await shownPid(window);
  await app.close();
  await expect.poll(() => isProcessRunning(beforeQuit), { timeout: 10_000 }).toBe(false);
});

test("says so when the agent is not installed", async () => {
  const { app, window } = await launch({ KOWHAI_CODEX_PATH: join(tmpdir(), "no-codex-here") });
  await window.getByTestId("agent-new-codex").click();
  await expect(window.getByTestId("agent-terminal-over")).toContainText("找不到 Codex");
  await app.close();
});
