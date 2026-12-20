import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function launch(userDataDir) {
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

const focusedTestId = (window) => window.evaluate(() => globalThis.document.activeElement?.getAttribute("data-testid") ?? null);
const shown = (locator) => locator.waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false);
const gone = (locator) => locator.waitFor({ state: "detached", timeout: 5_000 }).then(() => true, () => false);

export async function firstRunFeature({ evidence }) {
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-first-run-"));
  const shots = [];
  let current;
  try {
    current = await launch(userDataDir);
    const { window } = current;
    const start = window.getByTestId("library-empty");
    const startShown = await shown(start);
    const actions = await start.getByRole("button").allTextContents();
    const aiLine = await window.getByTestId("first-run-ai").textContent();
    shots.push(await evidence.screenshot(window, "first-run.png"));

    await window.getByTestId("first-run-identifier").click();
    const identifierScreen = await shown(window.getByTestId("import-screen"));
    const identifierFocus = await focusedTestId(window);

    await window.getByTestId("nav-library").click();
    await window.getByTestId("first-run-zotero").click();
    const zoteroScreen = await shown(window.getByTestId("import-screen"));
    const zoteroFocus = await focusedTestId(window);

    await window.getByTestId("nav-library").click();
    const chooser = window.waitForEvent("filechooser", { timeout: 5_000 }).then(() => true, () => false);
    await window.getByTestId("first-run-open-pdf").click();
    const pickerOpens = await chooser;

    await window.locator("body").press("?");
    const sheet = window.getByTestId("shortcut-sheet");
    const sheetOnKey = await shown(sheet);
    const sheetText = sheetOnKey ? await sheet.textContent() : "";
    shots.push(await evidence.screenshot(window, "shortcut-sheet.png"));
    await window.keyboard.press("Escape");
    const closedOnEscape = await gone(sheet);

    await window.getByTestId("nav-shortcuts").click();
    const sheetOnRail = await shown(sheet);
    await window.getByTestId("shortcut-sheet-close").click();
    const closedOnButton = await gone(sheet);

    await window.getByTestId("first-run-identifier").click();
    await window.getByTestId("import-identifiers").press("?");
    const typed = await window.getByTestId("import-identifiers").inputValue();
    const sheetWhileTyping = await sheet.count();

    const listed = ["Ctrl+Tab", "Ctrl+Shift+Tab", "Esc", "↑", "Enter"].every((key) => sheetText?.includes(key) === true);
    const platformKeys = process.platform === "darwin" ? ["⌘W", "⌘⇧F"] : ["Ctrl+W", "Ctrl+Shift+F"];
    return {
      checks: [
        { name: "a new profile shows the first-run start", pass: startShown },
        { name: "it offers 匯入 Zotero, 開啟 PDF and 用 DOI 或 arXiv 加入", pass: actions.length === 3 && ["匯入 Zotero", "開啟 PDF", "用 DOI 或 arXiv 加入"].every((title, index) => actions[index]?.startsWith(title) === true), actual: actions },
        { name: "it says AI claims stay 待確認 until a person confirms them", pass: aiLine?.includes("待確認") === true, actual: aiLine },
        { name: "用 DOI 或 arXiv 加入 opens 匯入 with the DOI field focused", pass: identifierScreen && identifierFocus === "import-identifiers", actual: identifierFocus },
        { name: "匯入 Zotero opens 匯入 with the export file picker focused", pass: zoteroScreen && zoteroFocus === "import-file", actual: zoteroFocus },
        { name: "開啟 PDF opens the file picker", pass: pickerOpens },
        { name: "? opens the shortcut sheet with the tab, review and platform keys", pass: sheetOnKey && listed && platformKeys.every((key) => sheetText?.includes(key) === true), actual: sheetText },
        { name: "Esc closes the sheet", pass: closedOnEscape },
        { name: "the rail's 快捷鍵 button opens it and 關閉 closes it", pass: sheetOnRail && closedOnButton },
        { name: "? typed in a field stays in the field", pass: typed === "?" && sheetWhileTyping === 0, actual: { typed, sheetWhileTyping } },
      ],
      screenshots: shots,
    };
  } finally {
    await current?.app.close().catch(() => current.app.process().kill());
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
