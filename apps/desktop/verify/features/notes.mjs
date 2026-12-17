import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const quoteText = "the twin tracks the core power distribution within 1.5 percent";

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe()) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function launch(userDataDir, syncFolder, withSample) {
  const env = { ...process.env, KOWHAI_SYNC_FOLDER: syncFolder };
  if (withSample) {
    env["KOWHAI_SAMPLE_LIBRARY"] = "1";
  } else {
    delete env["KOWHAI_SAMPLE_LIBRARY"];
  }
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir, env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
  return { app, window };
}

async function openNotes(window) {
  await window.getByTestId("nav-notes").click();
  await waitFor(async () => (await window.getByTestId("notes-screen").getAttribute("data-state")) === "ready");
}

async function openFirstNote(window) {
  await openNotes(window);
  const paper = window.getByTestId("notes-paper").first();
  await paper.waitFor({ state: "visible", timeout: 15_000 });
  await paper.click();
  const editor = window.getByTestId("note-editor");
  await editor.waitFor({ state: "visible", timeout: 15_000 });
  return editor;
}

async function sync(window) {
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("sync-now").click();
  const synced = await waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok");
  if (!synced) {
    throw new Error("Sync did not finish");
  }
}

async function typeAtEnd(window, editor, text) {
  await editor.click();
  await editor.evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = element.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await window.waitForTimeout(100);
  await window.keyboard.type(text);
}

async function noteText(window) {
  const editor = await openFirstNote(window);
  return editor.evaluate((element) => {
    const copy = element.cloneNode(true);
    for (const jump of copy.querySelectorAll('[data-testid="note-quote-jump"]')) {
      jump.remove();
    }
    return copy.textContent ?? "";
  });
}

export async function notesFeature({ evidence }) {
  const root = await mkdtemp(join(tmpdir(), "kowhai-verify-notes-"));
  const shared = join(root, "shared");
  const offlineA = join(root, "offline-a");
  const offlineB = join(root, "offline-b");
  const dirA = join(root, "a");
  const dirB = join(root, "b");
  const opened = [];
  const open = async (dir, folder, withSample = false) => {
    const profile = await launch(dir, folder, withSample);
    opened.push(profile.app);
    return profile;
  };
  const close = async (profile) => {
    await profile.app.close();
    opened.splice(opened.indexOf(profile.app), 1);
  };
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
  try {
    const a = await open(dirA, shared, true);
    await openNotes(a.window);
    const listed = await a.window.getByTestId("notes-paper").count();
    const pickShown = await a.window.getByTestId("notes-pick").isVisible();
    await both(a.window, "notes-pick");
    const editor = await openFirstNote(a.window);
    await editor.click();
    await a.window.keyboard.type("Error bound looks tight. ");
    await a.window.getByTestId("note-tool-bold").click();
    await a.window.keyboard.type("Compare with our CFD run.");
    await a.window.getByTestId("note-tool-bold").click();
    await a.window.getByTestId("note-quote-annotation").first().click();
    const bold = await editor.locator("strong").textContent();
    const quote = editor.getByTestId("note-quote");
    const quoted = await quote.getByTestId("note-quote-text").textContent();
    const quotePage = await quote.getAttribute("data-page-label");
    await both(a.window, "notes-written");
    await sync(a.window);
    await close(a);

    const aAgain = await open(dirA, shared);
    const kept = await noteText(aAgain.window);
    await close(aAgain);

    const b = await open(dirB, shared);
    await sync(b.window);
    const bFirst = await noteText(b.window);
    await close(b);

    const aOff = await open(dirA, offlineA);
    await typeAtEnd(aOff.window, await openFirstNote(aOff.window), " [A offline]");
    await close(aOff);
    const bOff = await open(dirB, offlineB);
    await typeAtEnd(bOff.window, await openFirstNote(bOff.window), " [B offline]");
    await close(bOff);

    const aOn = await open(dirA, shared);
    await sync(aOn.window);
    const bOn = await open(dirB, shared);
    await sync(bOn.window);
    await sync(aOn.window);
    const aMerged = await noteText(aOn.window);
    const bMerged = await noteText(bOn.window);
    shots.push(await evidence.screenshot(aOn.window, "notes-merged-a.png"));
    shots.push(await evidence.screenshot(bOn.window, "notes-merged-b.png"));
    const otherEmpty = await (async () => {
      await aOn.window.getByTestId("notes-paper").nth(1).click();
      return !((await aOn.window.getByTestId("note-editor").textContent()) ?? "").includes("Error bound");
    })();

    const written = `Error bound looks tight. Compare with our CFD run.${quoteText}`;
    return {
      checks: [
        { name: "the notes screen lists the two sample papers and asks to pick one", pass: listed === 2 && pickShown, actual: { listed, pickShown } },
        { name: "typed text with the bold button comes out bold", pass: bold === "Compare with our CFD run.", actual: bold },
        { name: "引用到筆記 inserts the highlight as a quote with its page", pass: quoted === quoteText && quotePage === "第 2 頁", actual: { quoted, quotePage } },
        { name: "the note is still there after a restart", pass: kept.startsWith(written), actual: kept },
        { name: "a second computer gets the note after one sync", pass: bFirst.startsWith(written), actual: bFirst },
        {
          name: "both computers end with both offline edits, in the same order",
          pass: aMerged === bMerged && aMerged.startsWith(written) && aMerged.includes("[A offline]") && aMerged.includes("[B offline]"),
          actual: { aMerged, bMerged },
        },
        { name: "another paper's note stays separate", pass: otherEmpty },
      ],
      screenshots: shots,
    };
  } finally {
    await Promise.all(opened.map((app) => app.close().catch(() => app.process().kill())));
    await rm(root, { recursive: true, force: true });
  }
}
