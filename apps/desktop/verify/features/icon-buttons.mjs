import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paperFile = join(appDir, "e2e/fixtures/eight-page-paper.pdf");

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function launch(userDataDir) {
  const env = { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" };
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  await waitFor(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900));
  await waitFor(async () => (await window.evaluate(() => globalThis.innerWidth)) === 1440);
  return { app, window };
}

async function describeButtons(window, testIds) {
  return window.evaluate((ids) => {
    return ids.map((id) => {
      const button = globalThis.document.querySelector(`[data-testid="${id}"]`);
      if (button === null) {
        return { id, found: false };
      }
      const box = button.getBoundingClientRect();
      const ownText = [...button.childNodes]
        .filter((node) => !(node instanceof globalThis.Element && node.classList.contains("k-icon-button-badge")))
        .map((node) => node.textContent ?? "")
        .join("")
        .trim();
      return { id, found: true, label: button.getAttribute("aria-label"), text: ownText, svg: button.querySelector("svg") !== null, width: Math.round(box.width), height: Math.round(box.height) };
    });
  }, testIds);
}

const iconOnly = (buttons) => buttons.every((each) => each.found && each.svg && each.text === "" && (each.label ?? "") !== "" && each.width >= 28 && each.height >= 28);

async function tipText(window) {
  const tip = window.getByTestId("icon-tip");
  return (await tip.isVisible().catch(() => false)) ? ((await tip.textContent()) ?? "") : null;
}

export async function iconButtonsFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-icons-"));
  const shots = [];
  const both = async (window, name) => {
    for (const theme of ["light", "dark"]) {
      await window.evaluate((value) => {
        globalThis.document.documentElement.dataset["theme"] = value;
      }, theme);
      shots.push(await evidence.screenshot(window, `${name}-${theme}.png`));
    }
    await window.evaluate(() => {
      delete globalThis.document.documentElement.dataset["theme"];
    });
  };
  let current;
  try {
    current = await launch(userDataDir);
    const { window } = current;

    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(paperFile);
    const opened = await waitFor(
      () => window.frameLocator('[data-testid="reader-frame"]').frameLocator('iframe[src*="viewer.html"]').locator(".textLayer span").first().isVisible(),
      30_000,
    );
    const readerIds = ["reader-spread-single", "reader-spread-double", "reader-view-more", "reader-reading-mode", "reader-panel-toggle"];
    const readerButtons = await describeButtons(window, readerIds);

    await window.getByTestId("reader-reading-mode").hover();
    const hoverTip = (await waitFor(async () => (await tipText(window)) !== null)) ? await tipText(window) : null;
    await both(window, "icons-reader-hover");
    await window.mouse.move(700, 600);
    const tipGone = await waitFor(async () => (await tipText(window)) === null);

    await window.getByTestId("reader-spread-single").focus();
    await window.keyboard.press("Tab");
    const focusedLabel = await window.evaluate(() => globalThis.document.activeElement?.getAttribute("aria-label") ?? null);
    const focusTip = (await waitFor(async () => (await tipText(window)) !== null)) ? await tipText(window) : null;
    await window.keyboard.press("Escape");
    const escClosed = await waitFor(async () => (await tipText(window)) === null);

    const toggle = window.getByTestId("reader-panel-toggle");
    const before = await toggle.boundingBox();
    await toggle.click();
    const hiddenLabel = await toggle.getAttribute("aria-label");
    const after = await toggle.boundingBox();
    shots.push(await evidence.screenshot(window, "icons-reader-panel-hidden.png"));
    await toggle.click();

    await window.getByTestId("nav-notes").click();
    await waitFor(async () => (await window.getByTestId("notes-screen").getAttribute("data-state")) === "ready");
    await window.getByTestId("notes-paper").first().click();
    const editorShown = await waitFor(() => window.getByTestId("note-editor").isVisible());
    const noteButtons = await describeButtons(window, ["note-tool-bold", "note-tool-italic", "note-tool-heading", "note-tool-bullets"]);
    await window.getByTestId("note-editor").click();
    await window.getByTestId("note-tool-bold").click();
    const boldPressed = (await window.getByTestId("note-tool-bold").getAttribute("aria-pressed")) === "true";
    await window.getByTestId("note-tool-italic").hover();
    const noteTip = (await waitFor(async () => (await tipText(window)) !== null)) ? await tipText(window) : null;
    await both(window, "icons-notes-toolbar");
    await window.mouse.move(700, 600);

    await window.getByTestId("nav-library").click();
    await window.getByTestId("folder-collapse").click();
    await window.getByTestId("folder-peek").click();
    const pinShown = await waitFor(() => window.getByTestId("folder-pin").isVisible());
    const folderButtons = await describeButtons(window, ["folder-pin"]);
    await window.getByTestId("folder-pin").click();
    const pinned = await waitFor(() => window.getByTestId("folder-column").isVisible());
    const collapseButtons = await describeButtons(window, ["folder-collapse"]);
    shots.push(await evidence.screenshot(window, "icons-library.png"));

    return {
      checks: [
        { name: "the reader bar's 單頁, 雙頁, 更多檢視, 閱讀模式 and 標註欄 are 28 px icon buttons with a name and no text", pass: opened && iconOnly(readerButtons), actual: readerButtons },
        { name: "hovering 閱讀模式 shows its name and shortcut in a tooltip, and it goes when the pointer leaves", pass: hoverTip?.startsWith("閱讀模式") === true && tipGone, actual: hoverTip },
        { name: "keyboard focus shows the focused button's name at once, and Escape hides it", pass: focusedLabel !== null && focusTip?.startsWith(focusedLabel) === true && escClosed, actual: { focusedLabel, focusTip } },
        { name: "the 標註欄 button keeps its size and place when pressed and names the hidden count", pass: JSON.stringify(before) === JSON.stringify(after) && hiddenLabel?.startsWith("顯示標註欄") === true, actual: { before, after, hiddenLabel } },
        { name: "the notes toolbar is four icon buttons, 粗體 shows pressed, and hovering 斜體 names it", pass: editorShown && iconOnly(noteButtons) && boldPressed && noteTip === "斜體", actual: { noteButtons, noteTip } },
        { name: "固定在左邊 and 收起資料夾欄 are icon buttons that still work", pass: pinShown && pinned && iconOnly([...folderButtons, ...collapseButtons]), actual: [...folderButtons, ...collapseButtons] },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
