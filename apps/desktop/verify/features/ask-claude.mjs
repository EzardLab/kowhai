import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { fakeAgentEnv } from "../../e2e/fixtures/fake-agent-shims.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const squeezed = (text) => text.replace(/\s/gu, "");

async function drag(window, box) {
  const middle = box.y + box.height / 2;
  await window.mouse.move(box.x + 1, middle);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
  await window.mouse.up();
}

export async function askClaudeFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai verify ask-"));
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
    const shown = async () => squeezed((await screen.textContent().catch(() => "")) ?? "");
    const waitShown = async (test) => {
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        if (test(await shown())) {
          return true;
        }
        await new Promise((done) => setTimeout(done, 200));
      }
      return false;
    };
    const asked = (text) => text.split("我的問題：").length - 1;
    const shots = [];

    await window.getByTestId("open-pdf").setInputFiles(join(appDir, "e2e/fixtures/sample-paper.pdf"));
    await window.getByTestId("open-pdf-name").filter({ hasText: "sample-paper.pdf" }).waitFor({ timeout: 15_000 });
    const paperId = (await window.getByTestId("reader-pane").getAttribute("data-paper")) ?? "";
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const line = reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: "People and agents read" }).first();
    await line.waitFor({ timeout: 30_000 });
    const placeOf = async () => {
      const box = await line.boundingBox();
      if (box === null) {
        throw new Error("The sample line has no position on screen");
      }
      return box;
    };
    const box = await placeOf();
    await drag(window, box);
    await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    const menu = reader.locator(".context-menu");
    const item = menu.getByText("問 Claude", { exact: true });
    const inMenu = await item.waitFor({ timeout: 5_000 }).then(() => true, () => false);
    shots.push(await evidence.screenshot(window, "ask-claude-menu.png"));
    await item.click();

    const panelShown = await window.getByTestId("agent-panel").waitFor({ timeout: 10_000 }).then(() => true, () => false);
    const typed = await waitShown((text) => asked(text) === 1);
    const firstText = await shown();
    const namesPaper = paperId !== "" && firstText.includes(paperId) && firstText.includes(squeezed("第 1 頁")) && firstText.includes("kowhai-library");
    const notSent = !firstText.includes("claudeheard");
    shots.push(await evidence.screenshot(window, "ask-claude-typed.png"));
    await window.keyboard.type("why");
    await window.keyboard.press("Enter");
    const sent = await waitShown((text) => text.includes("claudeheard[") && text.includes("我的問題：why]") && text.includes(squeezed("People and agents read")));

    await reader.locator(".toolbar-button.highlight").click();
    await drag(window, await placeOf());
    await window.getByTestId("annotation-event").first().waitFor({ timeout: 10_000 });
    await window.getByTestId("annotation-ask").first().click();
    const reused = await waitShown((text) => asked(text) === 3);
    const tabs = await window.getByTestId("agent-tab").allTextContents();
    shots.push(await evidence.screenshot(window, "ask-claude-highlight.png"));
    return {
      checks: [
        { name: "right-clicking selected words offers 問 Claude", pass: inMenu },
        { name: "問 Claude opens AI 對話 and types a question into a new Claude tab", pass: panelShown && typed },
        { name: "the question names the paper id and page and points at kowhai-library", pass: namesPaper, actual: firstText.slice(0, 400) },
        { name: "the question waits for the person and is not sent for them", pass: notSent },
        { name: "the person finishes and sends it", pass: sent },
        { name: "問 Claude on a highlight card reuses the open Claude tab", pass: reused && tabs.join("|") === "Claude", actual: tabs },
      ],
      screenshots: shots,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
