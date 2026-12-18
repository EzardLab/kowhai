import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { askApp } from "./agent-socket-client";

function group(window: Page, label: string) {
  return window.getByTestId("classify-group").filter({ has: window.getByTestId("classify-folder").getByText(label, { exact: true }) });
}

function row(window: Page, title: string) {
  return window.getByTestId("classify-suggestion").filter({ hasText: title });
}

test("a member reviews an agent's folder suggestions grouped by folder: rejects one with a reason, accepts one into a new folder, then accepts a whole group", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-folder-suggestions-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" } });
  const window = await app.firstWindow();
  await expect(window.getByTestId("app-root")).toBeVisible();
  const reactors = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Reactors" }));
  if (!reactors.ok) {
    throw new Error(reactors.message);
  }
  const snapshot = await window.evaluate(() => globalThis.kowhai.library.listPapers());
  const twin = snapshot.papers.find((paper) => paper.csl.title.startsWith("Digital twins"));
  const flow = snapshot.papers.find((paper) => paper.csl.title.startsWith("Physics-informed"));
  if (twin === undefined || flow === undefined) {
    throw new Error("The sample library is missing its papers");
  }

  await window.getByTestId("nav-review").click();
  await window.getByTestId("review-tab-folders").click();
  await expect(window.getByTestId("classify-empty")).toBeVisible();

  const first = await askApp(userDataDir, "classify:propose", {
    allowNewFolders: true,
    suggestions: [
      { paperId: twin.id, folderId: reactors.id, reason: "About reactor cores" },
      { paperId: flow.id, newFolder: { name: "Thermal hydraulics" }, reason: "About coolant flow" },
    ],
  });
  expect(first.value).toMatchObject({ ok: true, skipped: [] });

  await expect(window.getByTestId("classify-count")).toHaveText("2 個待確認，分到 2 個資料夾");
  await expect(window.getByTestId("review-tab-folders")).toContainText("2");
  await expect(window.getByTestId("classify-folder")).toHaveText(["Reactors", "Thermal hydraulics"]);
  await expect(group(window, "Thermal hydraulics").getByText("新資料夾，同意時會建立")).toBeVisible();
  await expect(row(window, "Digital twins").getByTestId("classify-reason")).toHaveText("AI 的理由：About reactor cores");
  await expect(window.getByTestId("classify-accept-group")).toHaveCount(0);

  await row(window, "Digital twins").getByTestId("classify-reject").click();
  await row(window, "Digital twins").getByTestId("classify-reject-reason").fill("先不要分");
  await row(window, "Digital twins").getByTestId("classify-reject-save").click();
  await expect(window.getByTestId("classify-suggestion")).toHaveCount(1);
  await expect(window.getByTestId("classify-count")).toHaveText("1 個待確認，分到 1 個資料夾");

  await row(window, "Physics-informed").getByTestId("classify-accept").click();
  await expect(window.getByTestId("classify-empty")).toBeVisible();
  const afterFirst = await window.evaluate(() => globalThis.kowhai.library.listPapers());
  expect(afterFirst.collections.find((folder) => folder.name === "Thermal hydraulics")?.paperIds).toEqual([flow.id]);
  expect(afterFirst.collections.find((folder) => folder.id === reactors.id)?.paperIds).toEqual([]);

  const second = await askApp(userDataDir, "classify:propose", {
    allowNewFolders: false,
    suggestions: [
      { paperId: twin.id, folderId: reactors.id, reason: "Reactor core modelling" },
      { paperId: flow.id, folderId: reactors.id, reason: "Reactor coolant" },
    ],
  });
  expect(second.value).toMatchObject({ ok: true, skipped: [] });
  await expect(group(window, "Reactors").getByTestId("classify-suggestion")).toHaveCount(2);
  await group(window, "Reactors").getByTestId("classify-accept-group").click();
  await expect(window.getByTestId("classify-empty")).toBeVisible();
  const afterGroup = await window.evaluate(() => globalThis.kowhai.library.listPapers());
  expect(new Set(afterGroup.collections.find((folder) => folder.id === reactors.id)?.paperIds)).toEqual(new Set([twin.id, flow.id]));

  await app.close();
});
