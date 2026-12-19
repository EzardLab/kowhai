import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { fakeAgentEnv, isProcessRunning } from "../../e2e/fixtures/fake-agent-shims.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export async function agentPanelFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai verify agent-"));
  let app;
  try {
    app = await electron.launch({
      args: [appDir, `--user-data-dir=${join(root, "profile")}`],
      cwd: appDir,
      env: { ...process.env, ...fakeAgentEnv(root, join(appDir, "e2e/fixtures/fake-agent-cli.mjs")) },
    });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    const screen = window.locator('[data-testid="agent-terminal"]:not([hidden]) .xterm-rows');
    const sees = (text) => screen.filter({ hasText: text }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const say = async (text) => {
      await window.keyboard.type(text);
      await window.keyboard.press("Enter");
    };
    const shots = [];
    await window.getByTestId("nav-import").click();
    await window.getByTestId("import-file").setInputFiles(join(appDir, "../../packages/importer/test/fixtures/zotero/library.json"));
    await window.getByTestId("import-summary").filter({ hasText: "新增 20 篇" }).waitFor({ timeout: 15_000 });
    await window.getByTestId("nav-library").click();
    await window.getByTestId("agent-panel-toggle").click();
    const empty = await window.getByTestId("agent-panel-empty").isVisible();
    shots.push(await evidence.screenshot(window, "agent-panel-empty.png"));

    await window.getByTestId("agent-new-claude").click();
    const claudeReady = await sees("claude ready");
    await say("這篇論文的方法是什麼？");
    const claudeHeard = await sees("claude heard [這篇論文的方法是什麼？]");
    await new Promise((done) => setTimeout(done, 1_000));
    await say("run kowhai-library papers --limit 2");
    const readsLibrary = await sees("20 papers in the library.");
    shots.push(await evidence.screenshot(window, "agent-panel-reads-library.png"));
    await say('run kowhai-library new-folder Reactors --reason "Core papers"');
    const askedToChange = await sees("Nothing has changed yet");
    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("review-tab-folders").click();
    const waiting = window.getByTestId("classify-suggestion").filter({ hasText: "建立空資料夾" });
    const waits = await waiting.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    const folderNames = () => window.evaluate(async () => (await globalThis.kowhai.library.listPapers()).collections.map((folder) => folder.name));
    const beforeAccept = await folderNames();
    shots.push(await evidence.screenshot(window, "agent-panel-folder-waits.png"));
    await waiting.getByTestId("classify-accept").click();
    await window.getByTestId("classify-empty").waitFor({ timeout: 10_000 });
    const afterAccept = await folderNames();
    await window.locator('[data-testid="agent-terminal"]:not([hidden]) .xterm-screen').click();
    await say('run kowhai-library delete-folder Reactors --reason "Not needed"');
    const deletion = window.getByTestId("classify-suggestion").filter({ hasText: "Reactors" });
    const deletionWaits = await deletion.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    const beforeDeletion = await folderNames();
    shots.push(await evidence.screenshot(window, "agent-panel-deletion-waits.png"));
    await deletion.getByTestId("classify-accept").click();
    await window.getByTestId("classify-empty").waitFor({ timeout: 10_000 });
    const afterDeletion = await folderNames();
    await window.getByTestId("nav-library").click();
    await window.getByTestId("agent-new-codex").click();
    const codexReady = await sees("codex ready");
    await say("second opinion");
    const codexHeard = await sees("codex heard [second opinion]");
    const tabs = await window.getByTestId("agent-tab").allTextContents();
    for (const theme of ["light", "dark"]) {
      await window.evaluate((value) => {
        globalThis.document.documentElement.dataset["theme"] = value;
      }, theme);
      shots.push(await evidence.screenshot(window, `agent-panel-${theme}.png`));
    }

    await window.getByTestId("agent-panel-hide").click();
    const hidden = await window.getByTestId("agent-panel").isHidden();
    await window.getByTestId("agent-panel-toggle").click();
    const kept = await sees("codex heard [second opinion]");
    const pid = Number(/pid=(\d+)\./.exec((await screen.textContent()) ?? "")?.[1]);
    const ranBefore = isProcessRunning(pid);
    await window.getByTestId("agent-tab-close").last().click();
    const deadline = Date.now() + 10_000;
    while (isProcessRunning(pid) && Date.now() < deadline) {
      await new Promise((done) => setTimeout(done, 200));
    }
    const stopped = !isProcessRunning(pid);
    await say("exit 0");
    const endedText = await window.getByTestId("agent-terminal-over").textContent({ timeout: 10_000 }).catch(() => null);
    shots.push(await evidence.screenshot(window, "agent-panel-ended.png"));
    return {
      checks: [
        { name: "AI 對話 opens an empty panel beside the reader", pass: empty },
        { name: "Claude starts and answers what was typed, Chinese included", pass: claudeReady && claudeHeard },
        { name: "the agent reads the library with kowhai-library", pass: readsLibrary },
        {
          name: "a folder the agent asks for is made only when the person accepts it",
          pass: askedToChange && waits && !beforeAccept.includes("Reactors") && afterAccept.includes("Reactors"),
          actual: { askedToChange, waits, beforeAccept, afterAccept },
        },
        {
          name: "a folder the agent asks to delete goes only when the person accepts it",
          pass: deletionWaits && beforeDeletion.includes("Reactors") && !afterDeletion.includes("Reactors"),
          actual: { deletionWaits, beforeDeletion, afterDeletion },
        },
        { name: "Codex runs in a second tab", pass: codexReady && codexHeard && tabs.join("|") === "Claude|Codex", actual: tabs },
        { name: "the talk is still there after hiding the panel", pass: hidden && kept },
        { name: "closing a tab stops its agent", pass: ranBefore && stopped, actual: { ranBefore, stopped } },
        { name: "a finished talk says so", pass: endedText?.includes("對話已結束（代碼 0）。") === true, actual: endedText },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
