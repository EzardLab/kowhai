import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { fakeAgentEnv } from "./fixtures/fake-agent-shims.mjs";
import { wideWindow } from "./wide-window";

function screen(window: Page) {
  return window.locator('[data-testid="agent-terminal"]:not([hidden]) .xterm-rows');
}

async function shown(window: Page): Promise<string> {
  return ((await screen(window).textContent()) ?? "").replace(/\s/gu, "");
}

async function shows(window: Page, text: string): Promise<void> {
  await expect.poll(() => shown(window), { timeout: 20_000 }).toContain(text.replace(/\s/gu, ""));
}

async function drag(window: Page, box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): Promise<void> {
  const middle = box.y + box.height / 2;
  await window.mouse.move(box.x + 1, middle);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
  await window.mouse.up();
}

test("asks Claude about selected words and about a highlight, leaving the question for the person to finish", async () => {
  const root = mkdtempSync(join(tmpdir(), "kowhai-ask-claude-"));
  const inherited = Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const app = await electron.launch({
    args: [".", `--user-data-dir=${join(root, "profile")}`],
    env: { ...Object.fromEntries(inherited), ...fakeAgentEnv(root, resolve("e2e/fixtures/fake-agent-cli.mjs")) },
  });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("open-pdf").setInputFiles(resolve("e2e/fixtures/sample-paper.pdf"));
    await expect(window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
    const paperId = (await window.getByTestId("reader-pane").getAttribute("data-paper")) ?? "";
    expect(paperId).not.toBe("");
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const line = reader.frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span", { hasText: "People and agents read" }).first();
    await expect(line).toBeVisible({ timeout: 30_000 });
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
    await expect(menu).toBeVisible();
    await window.screenshot({ path: test.info().outputPath("ask-claude-menu.png") });
    await menu.getByText("問 Claude", { exact: true }).click();

    await expect(window.getByTestId("agent-panel")).toBeVisible();
    await expect(window.getByTestId("agent-tab")).toHaveText(["Claude"]);
    await expect(screen(window)).toContainText("claude ready");
    await shows(window, "我的問題：");
    await shows(window, paperId);
    await shows(window, "第 1 頁");
    await shows(window, "kowhai-library");
    expect(await shown(window)).not.toContain("claudeheard");
    await window.keyboard.type("why");
    await window.keyboard.press("Enter");
    await shows(window, "claude heard [");
    await shows(window, "People and agents read");
    await shows(window, "我的問題：why]");
    await window.screenshot({ path: test.info().outputPath("ask-claude-selection.png") });

    await reader.locator(".toolbar-button.highlight").click();
    await expect(reader.locator(".toolbar-button.highlight")).toHaveClass(/\bactive\b/u);
    await drag(window, await placeOf());
    await expect(window.getByTestId("annotation-event")).toHaveCount(1);
    await window.getByTestId("annotation-ask").click();
    await expect(window.getByTestId("agent-tab")).toHaveCount(1);
    const asked = async () => (await shown(window)).split("我的問題：").length - 1;
    await expect.poll(asked, { timeout: 20_000 }).toBe(3);
    await window.keyboard.type("again");
    await window.keyboard.press("Enter");
    await shows(window, "我的問題：again]");
    await expect(window.getByTestId("reader-error")).toHaveCount(0);
  } finally {
    await app.close();
  }
});
