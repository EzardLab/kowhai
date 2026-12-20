import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { _electron as electron } from "@playwright/test";
import { createServer } from "vite";
import { buildInputs, buildOutputs, buildState } from "./build-freshness.mjs";
import { selectedMarkText, zoteroMarks } from "./zotero-marks.mjs";
import { notesFeature } from "./features/notes.mjs";
import { quoteJumpFeature } from "./features/quote-jump.mjs";
import { claimQuoteFeature } from "./features/claim-quote.mjs";
import { confirmMatchingClaimsFeature } from "./features/confirm-matching-claims.mjs";
import { copyCitationsFeature } from "./features/copy-citations.mjs";
import { readerClaimsFeature } from "./features/reader-claims.mjs";
import { relocateAnnotationFeature } from "./features/relocate-annotation.mjs";
import { readerViewFeature } from "./features/reader-view.mjs";
import { scrollbarsFeature } from "./features/scrollbars.mjs";
import { agentPanelFeature } from "./features/agent-panel.mjs";
import { askClaudeFeature } from "./features/ask-claude.mjs";
import { extractClaimsFeature } from "./features/extract-claims.mjs";
import { findPapersFeature } from "./features/find-papers.mjs";
import { relatedPapersFeature } from "./features/related-papers.mjs";
import { summaryCardFeature } from "./features/summary-card.mjs";
import { agentJobsFeature } from "./features/agent-jobs.mjs";
import { tasksFeature } from "./features/tasks.mjs";
import { jobQueueFeature } from "./features/job-queue.mjs";
import { openSyncedPdfFeature } from "./features/open-synced-pdf.mjs";
import { attachPdfFeature } from "./features/attach-pdf.mjs";
import { editPaperDetailsFeature } from "./features/edit-paper-details.mjs";
import { readerResumeFeature } from "./features/reader-resume.mjs";
import { readerTabsFeature } from "./features/reader-tabs.mjs";
import { readerLayoutFeature } from "./features/reader-layout.mjs";
import { readerReadingModeFeature } from "./features/reader-reading-mode.mjs";
import { folderOrganizingFeature } from "./features/folder-organizing.mjs";
import { zoteroPdfsFeature } from "./features/zotero-pdfs.mjs";
import { openLibrary, showAllPapers } from "./features/library-nav.mjs";
import { twoColumnNavFeature } from "./features/two-column-nav.mjs";
import { libraryColumnsFeature } from "./features/library-columns.mjs";
import { libraryKeyboardFeature } from "./features/library-keyboard.mjs";
import { sidePanelsFeature } from "./features/side-panels.mjs";
import { syncProgressFeature } from "./features/sync-progress.mjs";
import { syncCloudFeature } from "./features/sync-cloud.mjs";
import { openDriveFeature } from "./features/open-drive.mjs";
import { agentSocketFeature } from "./features/agent-socket.mjs";
import { folderSuggestionsFeature } from "./features/folder-suggestions.mjs";
import { libraryMcpFeature } from "./features/library-mcp.mjs";
import { lastPlaceFeature } from "./features/last-place.mjs";
import { iconButtonsFeature } from "./features/icon-buttons.mjs";
import { readingStatusFeature } from "./features/reading-status.mjs";
import { searchEverythingFeature } from "./features/search-everything.mjs";
import { dropPdfsFeature } from "./features/drop-pdfs.mjs";
import { firstRunFeature } from "./features/first-run.mjs";
import { comparisonsFeature } from "./features/comparisons.mjs";
import { compareFillFeature } from "./features/compare-fill.mjs";
import { undoFeature } from "./features/undo.mjs";
import { wideWindow } from "./wide-window.mjs";
import { parseShard, shardOf } from "./shard.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(appDir, "../..");

const features = {
  "open-app": async ({ app, window, evidence }) => {
    const visible = await waitFor(() =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((each) => each.isVisible())),
    );
    const root = window.getByTestId("app-root");
    await root.waitFor({ state: "visible", timeout: 15_000 });
    const title = await window.title();
    const platformText = await window.getByTestId("platform").textContent();
    const expectedVersion = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
    const versionText = await window.getByTestId("app-version").textContent({ timeout: 5_000 }).catch(() => null);
    const screenshot = await evidence.screenshot(window, "open-app.png");
    const icon = await app.evaluate(({ app: electronApp, nativeImage }) => {
      const image = nativeImage.createFromPath(`${electronApp.getAppPath()}/build/icon.png`);
      return { size: image.getSize(), png: image.isEmpty() ? null : image.toPNG().toString("base64") };
    });
    const iconShot = icon.png === null ? null : await evidence.file("app-icon.png", Buffer.from(icon.png, "base64"));
    return {
      checks: [
        { name: "a window is visible", pass: visible },
        { name: "app-root is visible", pass: await root.isVisible() },
        { name: "window title is Kowhai", pass: title === "Kowhai", actual: title },
        { name: "platform shows the current platform", pass: platformText === process.platform, actual: platformText },
        { name: "version matches the app version", pass: versionText === expectedVersion, actual: versionText },
        { name: "the app icon loads in Electron at 1024 px", pass: icon.size.width === 1024 && icon.size.height === 1024, actual: icon.size },
      ],
      screenshots: iconShot === null ? [screenshot] : [screenshot, iconShot],
    };
  },
  "app-shell": async ({ window, evidence }) => {
    const shots = [];
    const setTheme = (theme) =>
      window.evaluate((value) => {
        if (value === null) {
          delete globalThis.document.documentElement.dataset["theme"];
        } else {
          globalThis.document.documentElement.dataset["theme"] = value;
        }
      }, theme);
    const go = (hash) =>
      window.evaluate((value) => {
        globalThis.location.hash = value;
      }, hash);
    const both = async (name) => {
      for (const theme of ["light", "dark"]) {
        await setTheme(theme);
        shots.push(await evidence.screenshot(window, `${name}-${theme}.png`));
      }
      await setTheme(null);
    };
    await go("#/library");
    const library = window.getByTestId("library-screen");
    await library.waitFor({ state: "visible", timeout: 15_000 });
    const emptyShown = await window.getByTestId("library-empty").isVisible();
    const libraryError = await window.getByTestId("library-error").isVisible();
    const emptySummary = await window.getByTestId("library-summary").textContent();
    await both("library-empty");
    const chooser = window.waitForEvent("filechooser", { timeout: 5_000 }).then(() => true, () => false);
    await window.getByTestId("first-run-open-pdf").click();
    const pickerOpens = await chooser;
    const libraryCurrent = await window.getByTestId("nav-library").getAttribute("aria-current");
    await window.getByTestId("nav-sync").click();
    const syncShown = await window.getByTestId("sync-screen").waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false);
    const readerHidden = !(await window.getByTestId("reader-screen").isVisible());
    await both("sync");
    await go("#/library?sample");
    const rows = window.getByTestId("library-rows").getByTestId("library-row");
    await rows.first().waitFor({ state: "visible", timeout: 5_000 });
    const rowCount = await rows.count();
    const rowHeight = (await rows.first().boundingBox())?.height ?? 0;
    const firstTitle = () => rows.first().getByTestId("library-row-title").textContent();
    const addedFirst = await firstTitle();
    await window.locator('[data-paper-id="sample-rom-review"]').click();
    const detail = await window.getByTestId("paper-detail").textContent();
    const detailGap = await window.getByTestId("library-rows").evaluate((list) => {
      const line = list.querySelector('[data-paper-id="sample-rom-review"]');
      const opened = list.querySelector('[data-testid="paper-detail"]');
      return line && opened ? opened.getBoundingClientRect().top - line.getBoundingClientRect().bottom : Number.NaN;
    });
    await both("library-sample");
    await window.locator('[data-paper-id="sample-rom-review"]').click();
    const detailClosed = await window.getByTestId("paper-detail").waitFor({ state: "detached", timeout: 5_000 }).then(() => true, () => false);
    await window.getByTestId("library-sort-year").click();
    const newestYearFirst = await firstTitle();
    await window.getByTestId("library-sort-title").click();
    const titleFirst = await firstTitle();
    const titleDirection = await window.getByTestId("library-sort-title").getAttribute("data-direction");
    await both("library-sorted-title");
    await window.getByTestId("library-sort-title").click();
    await window.getByTestId("library-sort-title").click();
    const backToAdded = await firstTitle();
    await window.getByTestId("library-search").fill("鉛");
    const filtered = await rows.count();
    await window.evaluate(() => {
      globalThis.location.hash = "#/library";
      globalThis.location.reload();
    });
    await window.getByTestId("library-empty").waitFor({ state: "visible", timeout: 15_000 });
    return {
      checks: [
        { name: "the app opens on the empty library", pass: emptyShown && emptySummary === "還沒有論文", actual: emptySummary },
        { name: "the library loads the real library without an error", pass: !libraryError, actual: libraryError ? "library-error shown" : "no error" },
        { name: "the empty library's button opens the file picker, and the rail shows 書庫 as the current screen", pass: pickerOpens && libraryCurrent === "page", actual: { pickerOpens, libraryCurrent } },
        { name: "the sync screen opens from the rail and hides the reader", pass: syncShown && readerHidden },
        { name: "the sample library lists five papers", pass: rowCount === 5, actual: rowCount },
        { name: "each paper is one line, at most 40 px tall", pass: rowHeight > 0 && rowHeight <= 40, actual: rowHeight },
        { name: "the most recently added paper comes first", pass: addedFirst === "Uncertainty quantification for reduced-order reactor models", actual: addedFirst },
        { name: "selecting a paper shows its details", pass: detail?.includes("反應器數位分身") === true, actual: detail },
        { name: "the details open right below the paper's line", pass: Math.abs(detailGap) <= 2, actual: detailGap },
        { name: "clicking the paper again closes its details", pass: detailClosed, actual: detailClosed },
        { name: "the year column sorts newest first", pass: newestYearFirst === "Coupled CFD and system codes for lead-cooled fast reactors", actual: newestYearFirst },
        { name: "the title column sorts A to Z", pass: titleFirst === "Coupled CFD and system codes for lead-cooled fast reactors" && titleDirection === "asc", actual: `${titleFirst} (${titleDirection})` },
        { name: "a third click on a column goes back to the added order", pass: backToAdded === addedFirst, actual: backToAdded },
        { name: "searching narrows the list", pass: filtered === 1, actual: filtered },
      ],
      screenshots: shots,
    };
  },
  "read-pdf": async ({ window, evidence }) => {
    await window.getByTestId("open-pdf").setInputFiles(join(appDir, "e2e/fixtures/sample-paper.pdf"));
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const viewer = reader.frameLocator('iframe[src*="viewer.html"]');
    const line = viewer.locator(".textLayer span", { hasText: "People and agents read" }).first();
    const shown = await line.waitFor({ state: "visible", timeout: 30_000 }).then(() => true, () => false);
    const opened = await evidence.screenshot(window, "read-pdf-opened.png");
    await reader.locator(".toolbar-button.highlight").click();
    const box = await line.boundingBox();
    if (box === null) {
      throw new Error("The sample line has no position on screen");
    }
    const middle = box.y + box.height / 2;
    await window.mouse.move(box.x + 1, middle);
    await window.mouse.down();
    await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
    await window.mouse.up();
    const events = window.getByTestId("annotation-event");
    const gotEvent = await events.first().waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
    const eventText = gotEvent ? await events.first().textContent() : null;
    const eventType = gotEvent ? await events.first().getAttribute("data-type") : null;
    const eventPage = gotEvent ? await events.first().getAttribute("data-page") : null;
    const sidebarItems = (await waitFor(async () => (await zoteroMarks(window)).length > 0)) ? (await zoteroMarks(window)).length : 0;
    const drawn = await viewer.locator(".page canvas, .page svg").count();
    const errors = await window.getByTestId("reader-error").count();
    const highlightedShot = await evidence.screenshot(window, "read-pdf-highlighted.png");
    return {
      checks: [
        { name: "the PDF text is visible inside zotero/reader", pass: shown },
        { name: "the paper's tab shows the file name", pass: (await window.getByTestId("open-pdf-name").textContent()) === "sample-paper.pdf" },
        { name: "one annotation event came back from the reader", pass: (await events.count()) === 1, actual: await events.count() },
        {
          name: "the event is a highlight on page 1 quoting the dragged line",
          pass: eventType === "highlight" && eventPage === "1" && eventText?.includes("People and agents read") === true,
          actual: { eventType, eventPage, eventText },
        },
        { name: "zotero/reader holds the highlight", pass: sidebarItems === 1, actual: sidebarItems },
        { name: "the page is drawn", pass: drawn > 0, actual: drawn },
        { name: "no reader error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: [opened, highlightedShot],
    };
  },
  "annotate-pdf": async ({ evidence }) => {
    const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-annotate-"));
    const first = "People and agents read";
    const second = "A highlight on the line above";
    const green = "#5fb236";
    const note = "Key claim for chapter 2";
    let current;
    try {
      current = await launchReader(userDataDir);
      const events = current.window.getByTestId("annotation-event");
      await highlightLine(current.window, first);
      const oneCard = await waitFor(async () => (await events.count()) === 1);
      await highlightLine(current.window, second);
      const twoCards = await waitFor(async () => (await events.count()) === 2);
      const quotes = twoCards ? await events.allTextContents() : [];
      await events.nth(1).getByTestId("annotation-go").click();
      const wentToSecond = await waitFor(async () => (await selectedMarkText(current.window)).includes(second));
      await events.nth(0).getByTestId("annotation-go").click();
      const wentToFirst = await waitFor(async () => (await selectedMarkText(current.window)).includes(first));
      const goShot = await evidence.screenshot(current.window, "annotate-pdf-go.png");
      const commentBox = events.nth(0).getByTestId("annotation-comment");
      await commentBox.fill(note);
      await commentBox.blur();
      const commented = await waitFor(
        async () =>
          (await commentBox.inputValue().catch(() => null)) === note &&
          (await zoteroMarks(current.window)).filter((mark) => mark.comment === note).length === 1,
      );
      await events.nth(0).locator(`[data-testid="annotation-color"][data-color="${green}"]`).click();
      const recoloured = await waitFor(async () => (await events.nth(0).getAttribute("data-color")) === green);
      await events.nth(1).getByTestId("annotation-delete").click();
      const deleted = await waitFor(async () => (await events.count()) === 1);
      const readerItems = await waitFor(async () => (await zoteroMarks(current.window)).length === 1);
      const beforeShot = await evidence.screenshot(current.window, "annotate-pdf-edited.png");
      await current.app.close();

      current = await launchReader(userDataDir);
      const kept = current.window.getByTestId("annotation-event");
      const keptOne = await waitFor(async () => (await kept.count()) === 1, 30_000);
      const keptText = keptOne ? await kept.first().textContent() : null;
      const keptColor = keptOne ? await kept.first().getAttribute("data-color") : null;
      const keptRelocate = keptOne ? await kept.first().getAttribute("data-relocate") : null;
      const keptComment = keptOne ? await kept.first().getByTestId("annotation-comment").inputValue() : null;
      const redrawn = await waitFor(async () => (await zoteroMarks(current.window)).length === 1, 30_000);
      const errors = await current.window.getByTestId("reader-error").count();
      const afterShot = await evidence.screenshot(current.window, "annotate-pdf-reopened.png");
      return {
        checks: [
          { name: "the first highlight becomes one card", pass: oneCard },
          {
            name: "the second highlight adds a second card quoting its line",
            pass: twoCards && quotes[0]?.includes(first) === true && quotes[1]?.includes(second) === true,
            actual: quotes,
          },
          { name: "前往 on a card selects that highlight in zotero/reader", pass: wentToSecond && wentToFirst, actual: { wentToSecond, wentToFirst } },
          { name: "a comment typed under a card is saved and shown in zotero/reader", pass: commented },
          { name: "picking green recolours the first card", pass: recoloured },
          { name: "deleting the second card leaves one", pass: deleted },
          { name: "zotero/reader lists one highlight after the delete", pass: readerItems },
          {
            name: "after a restart the green highlight is still there and needs no relocating",
            pass: keptOne && keptText?.includes(first) === true && keptColor === green && keptRelocate === "no",
            actual: { keptText, keptColor, keptRelocate },
          },
          { name: "after a restart the comment is still there", pass: keptComment === note, actual: keptComment },
          { name: "zotero/reader draws the saved highlight again", pass: redrawn },
          { name: "no reader error is shown", pass: errors === 0, actual: errors },
        ],
        screenshots: [goShot, beforeShot, afterShot],
      };
    } finally {
      await current?.app.close().catch(() => current.app.process().kill());
      await rm(userDataDir, { recursive: true, force: true });
    }
  },
  "annotate-shapes": async ({ evidence }) => {
    const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-shapes-"));
    const boxed = "Check the second figure";
    let current;
    try {
      current = await launchReader(userDataDir);
      const card = (type) => current.window.locator(`[data-testid="annotation-event"][data-type="${type}"]`);
      await readerFrames(current.window).viewer.locator(".textLayer span").first().waitFor({ timeout: 30_000 });
      const page = await pointerOnFirstPage(current.window);
      await pickReaderTool(current.window, "ink");
      await page.drag([0.2, 0.3], [0.5, 0.45]);
      const inkCard = await waitFor(async () => (await card("ink").count()) === 1);
      await pickReaderTool(current.window, "area");
      await page.drag([0.55, 0.3], [0.85, 0.55]);
      const imageCard = await waitFor(async () => (await card("image").count()) === 1);
      await pickReaderTool(current.window, "text");
      await page.click([0.3, 0.75]);
      const textCard = await waitFor(async () => (await card("text").count()) === 1);
      const words = card("text").getByTestId("annotation-comment");
      await words.fill(boxed);
      await words.blur();
      const typed = await waitFor(async () => ((await card("text").textContent().catch(() => null)) ?? "").includes(boxed));
      const unsupported = await current.window.getByTestId("annotation-unsupported").count();
      const madeShot = await evidence.screenshot(current.window, "annotate-shapes-made.png");
      await current.app.close();

      current = await launchReader(userDataDir);
      const kept = current.window.getByTestId("annotation-event");
      const keptThree = await waitFor(async () => (await kept.count()) === 3, 30_000);
      const keptTypes = keptThree ? await kept.evaluateAll((cards) => cards.map((each) => each.getAttribute("data-type")).sort()) : [];
      const keptWords = keptThree ? await card("text").textContent() : null;
      const redrawn = await waitFor(async () => (await zoteroMarks(current.window)).length === 3, 30_000);
      const errors = await current.window.getByTestId("reader-error").count();
      const reopenedShot = await evidence.screenshot(current.window, "annotate-shapes-reopened.png");
      return {
        checks: [
          { name: "an ink stroke becomes a card", pass: inkCard },
          { name: "an image area becomes a card", pass: imageCard },
          { name: "a text box becomes a card", pass: textCard },
          { name: "words typed for the text box show on its card", pass: typed },
          { name: "nothing is reported as unsaveable", pass: unsupported === 0, actual: unsupported },
          { name: "after a restart all three are still there", pass: keptThree && JSON.stringify(keptTypes) === JSON.stringify(["image", "ink", "text"]), actual: keptTypes },
          { name: "after a restart the text box keeps its words", pass: keptWords?.includes(boxed) === true, actual: keptWords },
          { name: "zotero/reader draws all three again", pass: redrawn },
          { name: "no reader error is shown", pass: errors === 0, actual: errors },
        ],
        screenshots: [madeShot, reopenedShot],
      };
    } finally {
      await current?.app.close().catch(() => current.app.process().kill());
      await rm(userDataDir, { recursive: true, force: true });
    }
  },
  "sync-folder": async ({ evidence }) => {
    const root = await mkdtemp(join(tmpdir(), "kowhai-verify-sync-"));
    const shared = join(root, "shared");
    const offlineA = join(root, "offline-a");
    const offlineB = join(root, "offline-b");
    const dirA = join(root, "a");
    const dirB = join(root, "b");
    const opened = [];
    const open = async (dir, folder) => {
      const profile = await launchProfile(dir, folder);
      opened.push(profile.app);
      return profile;
    };
    const close = async (profile) => {
      await profile.app.close();
      opened.splice(opened.indexOf(profile.app), 1);
    };
    try {
      const a = await open(dirA, shared);
      await typeNote(a.window, "shared note");
      await syncAndRead(a.window);
      await close(a);
      const b = await open(dirB, shared);
      const bFirst = await syncAndRead(b.window);
      await close(b);
      const aOff = await open(dirA, offlineA);
      await typeNote(aOff.window, "A: shared note");
      await close(aOff);
      const bOff = await open(dirB, offlineB);
      await typeNote(bOff.window, "shared note :B");
      await close(bOff);
      const aOn = await open(dirA, shared);
      const aKept = await aOn.window.getByTestId("test-note").inputValue();
      await syncAndRead(aOn.window);
      const bOn = await open(dirB, shared);
      const bMerged = await syncAndRead(bOn.window);
      const aMerged = await syncAndRead(aOn.window);
      const statusText = await aOn.window.getByTestId("sync-status").textContent();
      await typeNote(aOn.window, "A: shared note :B, synced by itself");
      const bAuto = await waitFor(
        async () => (await bOn.window.getByTestId("test-note").inputValue()) === "A: shared note :B, synced by itself",
      );
      const scheduleText = await bOn.window.getByTestId("sync-schedule").textContent();
      await bOn.window.getByTestId("auto-sync").uncheck();
      const autoOff = await waitFor(
        async () => (await bOn.window.evaluate(() => globalThis.kowhai.sync.overview())).autoSync === false,
      );
      const shotA = await evidence.screenshot(aOn.window, "sync-folder-a.png");
      const shotB = await evidence.screenshot(bOn.window, "sync-folder-b.png");
      return {
        checks: [
          { name: "B gets A's first note after one sync", pass: bFirst === "shared note", actual: bFirst },
          { name: "A's offline edit survives a restart", pass: aKept === "A: shared note", actual: aKept },
          { name: "B ends with both offline edits", pass: bMerged === "A: shared note :B", actual: bMerged },
          { name: "A ends with both offline edits", pass: aMerged === "A: shared note :B", actual: aMerged },
          { name: "the status line says it synced", pass: statusText?.startsWith("已同步") === true, actual: statusText },
          { name: "B gets A's next edit without pressing sync", pass: bAuto },
          { name: "the screen says when it last synced", pass: scheduleText?.includes("上次同步") === true, actual: scheduleText },
          { name: "automatic sync can be turned off", pass: autoOff },
        ],
        screenshots: [shotA, shotB],
      };
    } finally {
      await Promise.all(opened.map((app) => app.close().catch(() => app.process().kill())));
      await rm(root, { recursive: true, force: true });
    }
  },
  versions: async ({ evidence }) => {
    const root = await mkdtemp(join(tmpdir(), "kowhai-verify-versions-"));
    const syncFolder = join(root, "sync");
    const exportParent = join(root, "export");
    await mkdir(syncFolder);
    await mkdir(exportParent);
    const seed = await loadSeed();
    let opened;
    try {
      seed(syncFolder, "seed-a", ["Attention is all you need"]);
      opened = await electron.launch({
        args: [appDir, `--user-data-dir=${join(root, "profile")}`],
        cwd: appDir,
        env: { ...process.env, KOWHAI_SYNC_FOLDER: syncFolder, KOWHAI_EXPORT_FOLDER: exportParent },
      });
      const window = await opened.firstWindow();
      await wideWindow(opened, window);
      const syncNow = async () => {
        await window.getByTestId("nav-sync").click();
        await window.getByTestId("sync-now").click();
        return waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok");
      };
      const firstSync = await syncNow();
      await window.getByTestId("nav-versions").click();
      const screenShown = await window.getByTestId("versions-screen").waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
      const autoAtStart = await waitFor(async () => (await window.locator('[data-testid="version-item"][data-reason="auto"]').count()) >= 1);
      await window.getByTestId("version-label").fill("one paper");
      await window.getByTestId("version-save").click();
      const saved = window.getByTestId("version-item").filter({ hasText: "one paper" });
      const savedShown = await waitFor(async () => (await saved.count()) === 1);
      const savedId = await saved.getAttribute("data-version");
      const savedShot = await evidence.screenshot(window, "versions-saved.png");
      await window.getByTestId("export-folder").click();
      await waitFor(async () => ((await window.getByTestId("versions-message").textContent()) ?? "").includes("kowhai-library"));
      const exportText = await window.getByTestId("versions-message").textContent();
      const exported = join(exportParent, "kowhai-library");
      const manifest = await exists(join(exported, "kowhai-export.json"));
      const gitRepo = await exists(join(exported, ".git"));
      const exportShot = await evidence.screenshot(window, "versions-exported.png");
      seed(syncFolder, "seed-b", ["Deep learning"]);
      const secondSync = await syncNow();
      await window.getByTestId("nav-versions").click();
      const item = window.locator(`[data-testid="version-item"][data-version="${savedId ?? ""}"]`);
      await item.getByTestId("version-restore").click();
      const confirmShot = await evidence.screenshot(window, "versions-confirm.png");
      await item.getByTestId("version-restore-confirm").click();
      await waitFor(async () => ((await window.getByTestId("versions-message").textContent()) ?? "").includes("書庫現在有"));
      const restoreText = await window.getByTestId("versions-message").textContent();
      const backupShown = await waitFor(async () => (await window.locator('[data-testid="version-item"][data-reason="before-restore"]').count()) === 1);
      const counts = await window.evaluate(async () => {
        const versions = await globalThis.kowhai.versions.list();
        const backup = versions.find((version) => version.reason === "before-restore")?.counts.papers;
        const now = (await globalThis.kowhai.versions.save("after restore")).counts.papers;
        return { backup, now };
      });
      const restoredShot = await evidence.screenshot(window, "versions-restored.png");
      return {
        checks: [
          { name: "the seeded paper arrives through the sync folder", pass: firstSync && secondSync },
          { name: "the versions screen opens from the rail", pass: screenShown },
          { name: "an automatic version is saved at start", pass: autoAtStart },
          { name: "a named version appears in the list", pass: savedShown },
          { name: "export writes kowhai-library with its manifest", pass: manifest },
          { name: "the export folder is a git repository", pass: gitRepo },
          { name: "the screen says where it exported", pass: exportText?.includes("kowhai-library") === true, actual: exportText },
          { name: "restoring removes the paper added after the version", pass: restoreText?.includes("書庫現在有 1 篇論文") === true, actual: restoreText },
          { name: "a before-restore backup appears and holds both papers", pass: backupShown && counts.backup === 2, actual: counts },
          { name: "the library holds one paper after the restore", pass: counts.now === 1, actual: counts },
        ],
        screenshots: [savedShot, exportShot, confirmShot, restoredShot],
      };
    } finally {
      if (opened) {
        await opened.close().catch(() => opened.process().kill());
      }
      await rm(root, { recursive: true, force: true });
      }
    },
  review: async ({ evidence }) => {
    const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-review-"));
    await copyFile(join(appDir, "e2e/fixtures/review-library.kowhai"), join(userDataDir, "library.kowhai"));
    const launchReview = async () => {
      const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir });
      const window = await app.firstWindow();
      await window.getByTestId("nav-tasks").click();
      await window.getByTestId("review-claim").first().waitFor({ state: "visible", timeout: 15_000 });
      return { app, window };
    };
    const claimTexts = ["Transformer 只用注意力機制", "28.4 BLEU", "P100", "多頭注意力"];
    const claimIds = [];
    const card = (window, index) => window.locator(`[data-testid="review-claim"][data-claim-id="${claimIds[index]}"]`);
    const stateOf = (window, index) => card(window, index).getAttribute("data-state");
    const shots = [];
    let app;
    try {
      const first = await launchReview();
      app = first.app;
      const { window } = first;
      const title = await window.getByTestId("review-title").textContent();
      const countBefore = await window.getByTestId("review-count").textContent();
      const cards = await window.getByTestId("review-claim").count();
      const flags = await window.getByTestId("review-quote-note").count();
      for (const text of claimTexts) {
        claimIds.push(await window.getByTestId("review-claim").filter({ hasText: text }).getAttribute("data-claim-id"));
      }
      for (const theme of ["light", "dark"]) {
        await window.evaluate((value) => {
          globalThis.document.documentElement.dataset["theme"] = value;
        }, theme);
        shots.push(await evidence.screenshot(window, `review-pending-${theme}.png`));
      }
      await window.evaluate(() => {
        delete globalThis.document.documentElement.dataset["theme"];
      });
      const flaggedCheck = await card(window, 2).getByTestId("review-quote").getAttribute("data-check");
      await card(window, 0).getByTestId("review-confirm").click();
      await waitFor(async () => (await stateOf(window, 0)) === "verified");
      await card(window, 1).getByTestId("review-edit").click();
      await card(window, 1).getByTestId("review-edit-text").fill("在 WMT 2014 英德翻譯拿到 28.4 BLEU。");
      await card(window, 1).getByTestId("review-edit-save").click();
      await waitFor(async () => (await stateOf(window, 1)) === "verified");
      await card(window, 2).getByTestId("review-reject").click();
      await card(window, 2).getByTestId("review-reject-reason").fill("原文找不到這句");
      await card(window, 2).getByTestId("review-reject-save").click();
      await waitFor(async () => (await stateOf(window, 2)) === "rejected");
      const countAfter = await window.getByTestId("review-count").textContent();
      await window.getByTestId("review-handled").locator("summary").click();
      shots.push(await evidence.screenshot(window, "review-done.png"));
      await app.close();
      app = undefined;
      const again = await launchReview();
      app = again.app;
      const states = await Promise.all([0, 1, 2, 3].map((index) => stateOf(again.window, index)));
      const edited = await card(again.window, 1).getByTestId("review-claim-text").textContent();
      const reason = await card(again.window, 2).getByTestId("review-reason").textContent();
      return {
        checks: [
          { name: "the sample paper's claims open", pass: title === "Attention Is All You Need", actual: title },
          { name: "four claims wait at the start", pass: countBefore === "4 個待確認" && cards === 4, actual: { countBefore, cards } },
          { name: "two quotes say why they do not match the paper", pass: flags === 2, actual: flags },
          { name: "the row explains a quote that was not found", pass: flaggedCheck === "not-found", actual: flaggedCheck },
          { name: "confirm, edit and reject leave one claim waiting", pass: countAfter === "1 個待確認", actual: countAfter },
          { name: "the review is kept after a restart", pass: JSON.stringify(states) === JSON.stringify(["verified", "verified", "rejected", "pending"]), actual: states },
          { name: "the edited text and the reason are kept", pass: edited === "在 WMT 2014 英德翻譯拿到 28.4 BLEU。" && reason === "退回原因：原文找不到這句", actual: { edited, reason } },
        ],
        screenshots: shots,
      };
    } finally {
      await app?.close();
      await rm(userDataDir, { recursive: true, force: true });
    }
  },
  notes: notesFeature,
  "quote-jump": quoteJumpFeature,
  "claim-quote": claimQuoteFeature,
  "reader-claims": readerClaimsFeature,
  "confirm-matching-claims": confirmMatchingClaimsFeature,
  "copy-citations": copyCitationsFeature,
  "relocate-annotation": relocateAnnotationFeature,
  "reader-view": readerViewFeature,
  "agent-panel": agentPanelFeature,
  "ask-claude": askClaudeFeature,
  "find-papers": findPapersFeature,
  "related-papers": relatedPapersFeature,
  "summary-card": summaryCardFeature,
  tasks: tasksFeature,
  "job-queue": jobQueueFeature,
  "agent-jobs": agentJobsFeature,
  "extract-claims": extractClaimsFeature,
  "open-synced-pdf": openSyncedPdfFeature,
  "attach-pdf": attachPdfFeature,
  "edit-paper-details": editPaperDetailsFeature,
  "reader-resume": readerResumeFeature,
  "reader-tabs": readerTabsFeature,
  "last-place": lastPlaceFeature,
  "reader-layout": readerLayoutFeature,
  "reader-reading-mode": readerReadingModeFeature,
  "folder-organizing": folderOrganizingFeature,
  "reading-status": readingStatusFeature,
  "search-everything": searchEverythingFeature,
  "drop-pdfs": dropPdfsFeature,
  undo: undoFeature,
  "design-gallery": async ({ window, evidence }) => {
    await window.evaluate(() => {
      window.location.hash = "#design";
      window.location.reload();
    });
    const gallery = window.getByTestId("design-gallery");
    const shown = await gallery.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
    const sections = ["gallery-colors", "gallery-type", "gallery-buttons", "gallery-fields", "gallery-tags", "gallery-papers", "gallery-annotations", "gallery-captures"];
    const pageColour = () => window.evaluate(() => globalThis.getComputedStyle(globalThis.document.body).backgroundColor);
    const shots = [];
    const capture = async (theme) => {
      await window.getByTestId(`theme-${theme}`).click();
      const colour = await pageColour();
      shots.push(await evidence.screenshot(window, `design-gallery-${theme}.png`));
      for (const section of sections) {
        const path = await evidence.file(`${section}-${theme}.png`, await window.getByTestId(section).screenshot());
        shots.push(path);
      }
      return colour;
    };
    const visible = await Promise.all(sections.map((section) => window.getByTestId(section).isVisible()));
    const rows = window.getByTestId("gallery-papers").locator(".k-paper-row");
    await rows.nth(1).click();
    const secondSelected = await rows.nth(1).getAttribute("aria-pressed");
    const firstSelected = await rows.nth(0).getAttribute("aria-pressed");
    const light = await capture("light");
    const dark = await capture("dark");
    await window.getByTestId("theme-system").click();
    const systemTheme = await window.evaluate(() => globalThis.document.documentElement.dataset["theme"] ?? null);
    await window.evaluate(() => {
      window.location.hash = "#/library";
      window.location.reload();
    });
    await window.getByTestId("app-root").waitFor({ state: "visible", timeout: 15_000 });
    return {
      checks: [
        { name: "the design gallery opens at #design", pass: shown },
        { name: "every gallery section is visible", pass: visible.every(Boolean), actual: visible },
        { name: "clicking a paper row selects it and clears the other", pass: secondSelected === "true" && firstSelected === "false", actual: { firstSelected, secondSelected } },
        { name: "the light theme paints surface-page #fbf8f1", pass: light === "rgb(251, 248, 241)", actual: light },
        { name: "the dark theme paints surface-page #131a16", pass: dark === "rgb(19, 26, 22)", actual: dark },
        { name: "System removes the theme override", pass: systemTheme === null, actual: systemTheme },
      ],
      screenshots: shots,
    };
  },
  import: async ({ window, evidence }) => {
    const exportFile = join(repoRoot, "packages/importer/test/fixtures/zotero/library.json");
    await window.getByTestId("nav-import").click();
    const shown = await window.getByTestId("import-screen").waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
    const summary = window.getByTestId("import-summary");
    await window.getByTestId("import-file").setInputFiles(exportFile);
    const firstDone = await summary.filter({ hasText: "新增 20 篇" }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const added = await window.getByTestId("import-added").locator("li").count();
    const firstShot = await evidence.screenshot(window, "import-added.png");
    await window.getByTestId("import-file").setInputFiles(exportFile);
    const secondDone = await summary.filter({ hasText: "20 篇已在書庫" }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const secondText = await summary.textContent();
    await window.getByTestId("import-identifiers").fill("no identifier here");
    await window.getByTestId("import-lookup").click();
    const problem = window.getByTestId("import-problems").locator("li").first();
    const problemShown = await problem.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    const problemText = problemShown ? await problem.textContent() : null;
    const problemShot = await evidence.screenshot(window, "import-problem.png");
    await window.getByTestId("import-pdf").setInputFiles(join(appDir, "e2e/fixtures/sample-paper.pdf"));
    const pdfProblem = window.getByTestId("import-problems").locator("li").filter({ hasText: "sample-paper.pdf" });
    const pdfShown = await pdfProblem.waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const pdfText = pdfShown ? await pdfProblem.textContent() : null;
    const pdfShot = await evidence.screenshot(window, "import-pdf.png");
    const errors = await window.getByTestId("import-error").count();
    return {
      checks: [
        { name: "匯入 opens from the rail", pass: shown },
        { name: "the 20-paper Zotero export adds 20 papers", pass: firstDone && added === 20, actual: added },
        { name: "importing the same file again adds nothing and lists 20 repeats", pass: secondDone && secondText === "新增 0 篇，20 篇已在書庫", actual: secondText },
        { name: "text with no DOI or arXiv id says so", pass: problemText?.includes("找不到 DOI 或 arXiv 編號") === true, actual: problemText },
        { name: "a PDF with no DOI is read and asks for its DOI", pass: pdfText?.includes("前 2 頁找不到 DOI 或 arXiv 編號") === true, actual: pdfText },
        { name: "no import error is shown", pass: errors === 0, actual: errors },
      ],
      screenshots: [firstShot, problemShot, pdfShot],
    };
  },
  "zotero-folders": async ({ window, evidence }) => {
    const rdfFile = join(repoRoot, "packages/importer/test/fixtures/zotero/library.rdf");
    const folder = (name) => window.getByTestId("nav-collection").filter({ hasText: name });
    const title = window.getByTestId("library-title");
    const rows = window.getByTestId("library-rows").locator(":scope > *");
    await window.getByTestId("nav-import").click();
    await window.getByTestId("import-file").setInputFiles(rdfFile);
    const summary = window.getByTestId("import-summary");
    const imported = await summary.filter({ hasText: "放進 4 個資料夾" }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const summaryText = await summary.textContent();
    const folderLines = await window.getByTestId("import-folders").locator("li").allTextContents();
    const importShot = await evidence.screenshot(window, "zotero-folders-import.png");
    await openLibrary(window);
    const topLevel = await window.getByTestId("nav-collection").locator(".nav-item-label").allTextContents();
    await folder("Machine learning").click();
    const mlTitle = await title.textContent();
    const mlRows = await rows.count();
    await window.getByTestId("nav-collection-toggle").first().click();
    const opened = await folder("Thermal striping").waitFor({ timeout: 5_000 }).then(() => true, () => false);
    await folder("Thermal striping").click();
    const childTitle = await title.textContent();
    const childRows = await rows.count();
    const treeShot = await evidence.screenshot(window, "zotero-folders-tree.png");
    await showAllPapers(window);
    const allTitle = await title.textContent();
    return {
      checks: [
        { name: "a Zotero RDF export files papers into 4 folders", pass: imported, actual: summaryText },
        {
          name: "the report lists each folder with its paper count",
          pass: folderLines.join("|") === "Thermal hydraulics（1 篇）|Machine learning（3 篇）|Empty for now（0 篇）|Thermal hydraulics / Thermal striping（1 篇）",
          actual: folderLines,
        },
        { name: "the folders column lists the top folders by name", pass: topLevel.join("|") === "Empty for now|Machine learning|Thermal hydraulics", actual: topLevel },
        { name: "a folder shows only its papers", pass: mlTitle === "Machine learning" && mlRows === 3, actual: `${mlTitle} ${mlRows}` },
        {
          name: "a subfolder opens under its parent and shows its paper",
          pass: opened && childTitle === "Thermal hydraulics / Thermal striping" && childRows === 1,
          actual: `${childTitle} ${childRows}`,
        },
        { name: "全部論文 shows the whole library again", pass: allTitle === "全部論文", actual: allTitle },
      ],
      screenshots: [importShot, treeShot],
    };
  },
  "zotero-pdfs": zoteroPdfsFeature,
  "two-column-nav": twoColumnNavFeature,
  "library-columns": libraryColumnsFeature,
  "library-keyboard": libraryKeyboardFeature,
  "side-panels": sidePanelsFeature,
  "sync-progress": syncProgressFeature,
  "sync-cloud": syncCloudFeature,
  "agent-socket": agentSocketFeature,
  "folder-suggestions": folderSuggestionsFeature,
  "library-mcp": libraryMcpFeature,
  scrollbars: scrollbarsFeature,
  "icon-buttons": iconButtonsFeature,
  "first-run": firstRunFeature,
  comparisons: comparisonsFeature,
  "compare-fill": compareFillFeature,
  "open-drive": openDriveFeature,
};

async function loadSeed() {
  const server = await createServer({
    root: appDir,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    const module = await server.ssrLoadModule(join(appDir, "e2e/seed-library.ts"));
    return module.writeSeedDevice;
  } finally {
    await server.close();
  }
}

async function launchReader(userDataDir) {
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("open-pdf").setInputFiles(join(appDir, "e2e/fixtures/sample-paper.pdf"));
  await readerFrames(window).viewer.locator(".textLayer span").first().waitFor({ state: "visible", timeout: 30_000 });
  return { app, window };
}

function readerFrames(window) {
  const reader = window.frameLocator('[data-testid="reader-frame"]');
  return { reader, viewer: reader.frameLocator('iframe[src*="viewer.html"]') };
}

async function highlightLine(window, text) {
  const { reader, viewer } = readerFrames(window);
  const line = viewer.locator(".textLayer span", { hasText: text }).first();
  await line.waitFor({ state: "visible", timeout: 30_000 });
  const tool = reader.locator(".toolbar-button.highlight");
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
  const box = await line.boundingBox();
  if (box === null) {
    throw new Error(`The line ${JSON.stringify(text)} has no position on screen`);
  }
  const middle = box.y + box.height / 2;
  await window.mouse.move(box.x + 1, middle);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width - 1, middle, { steps: 10 });
  await window.mouse.up();
}

async function pickReaderTool(window, name) {
  const tool = readerFrames(window).reader.locator(`.toolbar-button.${name}`);
  if (!((await tool.getAttribute("class")) ?? "").split(" ").includes("active")) {
    await tool.click();
  }
}

async function pointerOnFirstPage(window) {
  const page = readerFrames(window).viewer.locator('.page[data-page-number="1"]');
  const box = await page.boundingBox();
  if (box === null) {
    throw new Error("The first page has no position on screen");
  }
  const position = ([fx, fy]) => ({ x: box.width * fx, y: box.height * fy });
  return {
    async drag(from, to) {
      await page.hover({ position: position(from), force: true });
      await window.mouse.down();
      for (let step = 1; step <= 10; step += 1) {
        const t = step / 10;
        await page.hover({ position: position([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]), force: true });
      }
      await window.mouse.up();
    },
    click: (spot) => page.click({ position: position(spot), force: true }),
  };
}

async function launchProfile(userDataDir, syncFolder) {
  const app = await electron.launch({
    args: [appDir, `--user-data-dir=${userDataDir}`],
    cwd: appDir,
    env: { ...process.env, KOWHAI_SYNC_FOLDER: syncFolder, KOWHAI_SYNC_INTERVAL_MS: "1000" },
  });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-sync").click();
  await window.getByTestId("test-note").waitFor({ state: "visible", timeout: 15_000 });
  await waitFor(() => window.getByTestId("test-note").isEnabled());
  return { app, window };
}

async function typeNote(window, text) {
  await window.getByTestId("test-note").fill(text);
  const reached = await waitFor(async () => (await window.evaluate(() => globalThis.kowhai.library.getNote())) === text);
  if (!reached) {
    throw new Error(`Main never got the note ${JSON.stringify(text)}`);
  }
}

async function syncAndRead(window) {
  await window.getByTestId("sync-now").click();
  await waitFor(async () => (await window.getByTestId("sync-status").getAttribute("data-state")) === "ok");
  return window.getByTestId("test-note").inputValue();
}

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

async function ensureFreshBuild({ allowBuild }) {
  const build = await buildState({ inputs: buildInputs(appDir, repoRoot), outputs: buildOutputs(appDir), root: repoRoot });
  if (build.state === "fresh") {
    return;
  }
  const reason = build.state === "missing"
    ? `No build found (${build.missing}).`
    : `The build in apps/desktop/out is older than ${build.newer.length} source file(s), first ${build.newer.slice(0, 3).join(", ")}.`;
  if (!allowBuild) {
    throw new Error(`${reason} Run \`pnpm build\` first, or drop --no-build.`);
  }
  console.log(`${reason} Building the app first.`);
  const result = spawnSync("pnpm", ["run", "build"], { cwd: appDir, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    throw new Error(`pnpm build failed with exit code ${String(result.status)}.`);
  }
  const after = await buildState({ inputs: buildInputs(appDir, repoRoot), outputs: buildOutputs(appDir), root: repoRoot });
  if (after.state !== "fresh") {
    throw new Error(`The build is still not fresh after pnpm build: ${JSON.stringify(after)}`);
  }
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function stamp() {
  return new Date().toISOString().replaceAll(":", "-").replace(/\.\d+Z$/, "Z");
}

async function main() {
  const { values } = parseArgs({
    options: {
      feature: { type: "string", multiple: true },
      out: { type: "string" },
      doctor: { type: "boolean", default: false },
      "no-build": { type: "boolean", default: false },
      shard: { type: "string" },
      list: { type: "boolean", default: false },
    },
  });
  const named = values.feature ?? Object.keys(features);
  const unknown = named.filter((name) => !(name in features));
  if (unknown.length > 0) {
    throw new Error(`Unknown feature: ${unknown.join(", ")}. Known: ${Object.keys(features).join(", ")}`);
  }
  const shard = values.shard === undefined ? null : parseShard(values.shard);
  const selected = shard === null ? named : shardOf(named, shard);
  if (values.list) {
    console.log(selected.join("\n"));
    return;
  }

  await ensureFreshBuild({ allowBuild: !values["no-build"] });
  if (process.platform === "linux" && !process.env["DISPLAY"] && !process.env["WAYLAND_DISPLAY"]) {
    throw new Error("No display on Linux. Run under `xvfb-run -a`.");
  }

  const outDir = values.out === undefined
    ? join(repoRoot, "verify-artifacts", shard === null ? stamp() : `${stamp()}-shard-${String(shard.index)}-of-${String(shard.total)}`)
    : resolve(process.env["INIT_CWD"] ?? process.cwd(), values.out);
  await mkdir(outDir, { recursive: true });
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-"));
  const evidence = {
    screenshot: async (window, name) => {
      const path = join(outDir, name);
      await window.screenshot({ path });
      return path;
    },
    file: async (name, bytes) => {
      const path = join(outDir, name);
      await writeFile(path, bytes);
      return path;
    },
  };

  const report = { startedAt: new Date().toISOString(), platform: process.platform, shard: shard === null ? null : `${String(shard.index)}/${String(shard.total)}`, outDir, doctor: {}, features: [], passed: false };
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir });
    const window = await app.firstWindow();
    await wideWindow(app, window);
    report.doctor = {
      pid: app.process().pid,
      electron: await app.evaluate(() => process.versions.electron),
      userData: await app.evaluate(({ app: electronApp }) => electronApp.getPath("userData")),
      isolated: false,
    };
    report.doctor.isolated = (await realpath(report.doctor.userData)) === (await realpath(userDataDir));
    if (!values.doctor) {
      for (const name of selected) {
        try {
          const result = await features[name]({ app, window, evidence });
          report.features.push({ name, ...result, pass: result.checks.every((check) => check.pass) });
        } catch (error) {
          const screenshot = await evidence.screenshot(window, `${name}-failure.png`).catch(() => null);
          report.features.push({ name, pass: false, error: String(error), screenshots: screenshot ? [screenshot] : [] });
        }
      }
    }
    report.passed = report.doctor.isolated && report.features.every((feature) => feature.pass);
  } finally {
    if (app) {
      await app.close().catch(() => app.process().kill());
    }
    await rm(userDataDir, { recursive: true, force: true });
  }

  report.finishedAt = new Date().toISOString();
  await writeFile(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  const lines = [
    `# Verify report: ${report.passed ? "PASS" : "FAIL"}`,
    "",
    `- Platform: ${report.platform}`,
    ...(report.shard === null ? [] : [`- Shard: ${report.shard} (${String(selected.length)} features)`]),
    `- Electron: ${report.doctor.electron ?? "not started"}`,
    `- Isolated user data dir: ${report.doctor.isolated ? "yes" : "no"}`,
    "",
    ...report.features.flatMap((feature) => [
      `## ${feature.name}: ${feature.pass ? "PASS" : "FAIL"}`,
      ...(feature.checks ?? []).map((check) => `- [${check.pass ? "x" : " "}] ${check.name}${check.pass ? "" : ` (got ${JSON.stringify(check.actual)})`}`),
      ...(feature.error ? [`- Error: ${feature.error}`] : []),
      ...(feature.screenshots ?? []).map((path) => `- Screenshot: ${path}`),
      "",
    ]),
  ];
  await writeFile(join(outDir, "report.md"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  console.log(`Evidence: ${outDir}`);
  process.exitCode = report.passed ? 0 : 1;
}

main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 2;
});
