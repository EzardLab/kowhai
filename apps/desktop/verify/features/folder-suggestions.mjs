import { mkdtemp, readFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function askApp(profile, call, input) {
  const info = JSON.parse(await readFile(join(profile, "agent-socket.json"), "utf8"));
  return new Promise((done, fail) => {
    const socket = connect(info.path);
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      buffer += chunk;
      const end = buffer.indexOf("\n");
      if (end >= 0) {
        socket.destroy();
        done(JSON.parse(buffer.slice(0, end)));
      }
    });
    socket.on("error", fail);
    socket.write(`${JSON.stringify({ id: "verify", token: info.token, call, input })}\n`);
  });
}

function folderOf(snapshot, match) {
  return snapshot.collections.find(match)?.paperIds ?? [];
}

export async function folderSuggestionsFeature({ evidence }) {
  const profile = await mkdtemp(join(tmpdir(), "kowhai-verify-folder-suggestions-"));
  const env = { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" };
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${profile}`], cwd: appDir, env });
  try {
    const window = await app.firstWindow();
    await window.getByTestId("app-root").waitFor({ state: "visible" });
    const reactors = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Reactors" }));
    const snapshot = await window.evaluate(() => globalThis.kowhai.library.listPapers());
    const twin = snapshot.papers.find((paper) => paper.csl.title.startsWith("Digital twins"));
    const flow = snapshot.papers.find((paper) => paper.csl.title.startsWith("Physics-informed"));

    await window.getByTestId("nav-review").click();
    await window.getByTestId("review-tab-folders").click();
    const emptyShown = await window.getByTestId("classify-empty").isVisible();

    const first = await askApp(profile, "classify:propose", {
      allowNewFolders: true,
      suggestions: [
        { paperId: twin.id, folderId: reactors.id, reason: "About reactor cores" },
        { paperId: flow.id, newFolder: { name: "Thermal hydraulics" }, reason: "About coolant flow" },
      ],
    });
    const count = window.getByTestId("classify-count");
    await count.filter({ hasText: "2 個待確認" }).waitFor({ state: "visible", timeout: 10_000 });
    const countText = await count.textContent();
    const folders = await window.getByTestId("classify-folder").allTextContents();
    const newTag = await window.getByTestId("classify-group").filter({ hasText: "Thermal hydraulics" }).getByText("新資料夾，同意時會建立").isVisible();
    const groupsShot = await evidence.screenshot(window, "folder-suggestions-groups.png");

    const twinRow = window.getByTestId("classify-suggestion").filter({ hasText: "Digital twins" });
    await twinRow.getByTestId("classify-reject").click();
    await twinRow.getByTestId("classify-reject-reason").fill("先不要分");
    const rejectShot = await evidence.screenshot(window, "folder-suggestions-reject.png");
    await twinRow.getByTestId("classify-reject-save").click();
    await window.getByTestId("classify-count").filter({ hasText: "1 個待確認" }).waitFor({ state: "visible", timeout: 10_000 });

    await window.getByTestId("classify-suggestion").filter({ hasText: "Physics-informed" }).getByTestId("classify-accept").click();
    await window.getByTestId("classify-empty").waitFor({ state: "visible", timeout: 10_000 });
    const afterFirst = await window.evaluate(() => globalThis.kowhai.library.listPapers());
    const thermal = folderOf(afterFirst, (folder) => folder.name === "Thermal hydraulics");
    const reactorsAfterReject = folderOf(afterFirst, (folder) => folder.id === reactors.id);

    const second = await askApp(profile, "classify:propose", {
      allowNewFolders: false,
      suggestions: [
        { paperId: twin.id, folderId: reactors.id, reason: "Reactor core modelling" },
        { paperId: flow.id, folderId: reactors.id, reason: "Reactor coolant" },
      ],
    });
    const groupButton = window.getByTestId("classify-accept-group");
    await groupButton.waitFor({ state: "visible", timeout: 10_000 });
    const groupLabel = await groupButton.textContent();
    const groupShot = await evidence.screenshot(window, "folder-suggestions-group-accept.png");
    await groupButton.click();
    await window.getByTestId("classify-empty").waitFor({ state: "visible", timeout: 10_000 });
    const reactorsAfterGroup = folderOf(await window.evaluate(() => globalThis.kowhai.library.listPapers()), (folder) => folder.id === reactors.id);
    const emptyShot = await evidence.screenshot(window, "folder-suggestions-empty.png");

    return {
      checks: [
        { name: "the 分類建議 tab shows an empty state when no suggestion waits", pass: emptyShown, actual: emptyShown },
        { name: "an agent's proposal through the socket appears without a reload", pass: first.value?.ok === true && countText === "2 個待確認，分到 2 個資料夾", actual: { proposed: first.value, countText } },
        { name: "suggestions are grouped by target folder, existing folders first", pass: folders.join("|") === "Reactors|Thermal hydraulics", actual: folders },
        { name: "a folder that does not exist yet is marked as created on accept", pass: newTag, actual: newTag },
        { name: "rejecting with a reason removes the suggestion and leaves the paper unfiled", pass: reactorsAfterReject.length === 0, actual: reactorsAfterReject },
        { name: "accepting a new-folder suggestion creates the folder with the paper in it", pass: thermal.length === 1 && thermal[0] === flow.id, actual: thermal },
        {
          name: "整組同意 accepts every suggestion in the group",
          pass: second.value?.ok === true && groupLabel === "整組同意（2）" && reactorsAfterGroup.length === 2 && reactorsAfterGroup.includes(twin.id) && reactorsAfterGroup.includes(flow.id),
          actual: { groupLabel, reactorsAfterGroup },
        },
      ],
      screenshots: [groupsShot, rejectShot, groupShot, emptyShot],
    };
  } finally {
    await app.close().catch(() => app.process().kill());
  }
}
