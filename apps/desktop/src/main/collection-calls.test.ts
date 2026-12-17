import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, getPaperCollection, listPaperCollections, listPapers } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { changeCollection } from "./collection-calls";
import { LibraryHost } from "./library-host";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-collections-")), mode: "off", store: undefined });
}

function paper(library: LibraryHost, title: string): string {
  const added = addPaper(library.library, library.owner().id, { csl: { type: "article-journal", title } });
  if (!added.ok) {
    throw new Error(added.message);
  }
  return added.value.id;
}

function created(outcome: ReturnType<typeof changeCollection>): string {
  if (!outcome.ok) {
    throw new Error(outcome.message);
  }
  return outcome.id;
}

describe("changeCollection", () => {
  it("creates a folder and a subfolder, renames one and puts papers in and out", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const b = paper(library, "Reduced-order models");
    const top = created(changeCollection(library, { kind: "create", name: " 熱流 " }));
    const sub = created(changeCollection(library, { kind: "create", name: "鉛鉍冷卻", parentId: top }));
    expect(getPaperCollection(library.library, sub)?.parentId).toBe(top);
    expect(changeCollection(library, { kind: "rename", id: top, name: "熱傳" })).toEqual({ ok: true, id: top });
    expect(getPaperCollection(library.library, top)?.name).toBe("熱傳");
    changeCollection(library, { kind: "add", id: sub, paperIds: [a, b] });
    expect(getPaperCollection(library.library, sub)?.paperIds.toSorted()).toEqual([a, b].toSorted());
    changeCollection(library, { kind: "take-out", id: sub, paperIds: [a] });
    expect(getPaperCollection(library.library, sub)?.paperIds).toEqual([b]);
    await library.close();
  });

  it("removes a folder with its subfolders and keeps the papers in the library", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const top = created(changeCollection(library, { kind: "create", name: "熱流" }));
    const sub = created(changeCollection(library, { kind: "create", name: "鉛鉍冷卻", parentId: top }));
    changeCollection(library, { kind: "add", id: sub, paperIds: [a] });
    expect(changeCollection(library, { kind: "remove", id: top })).toEqual({ ok: true, id: top });
    expect(listPaperCollections(library.library)).toEqual([]);
    expect(listPapers(library.library).map((each) => each.id)).toEqual([a]);
    await library.close();
  });

  it("says why it could not change a folder, in words the user can act on", async () => {
    const library = await host();
    const top = created(changeCollection(library, { kind: "create", name: "熱流" }));
    expect(changeCollection(library, { kind: "create", name: "熱流" })).toEqual({ ok: false, message: "這一層已經有叫「熱流」的資料夾" });
    expect(changeCollection(library, { kind: "create", name: "   " })).toEqual({ ok: false, message: "資料夾名稱要有 1 到 100 個字" });
    expect(changeCollection(library, { kind: "rename", id: "gone", name: "x" })).toEqual({
      ok: false,
      message: "找不到這個資料夾，可能已經在另一台電腦刪掉了",
    });
    expect(changeCollection(library, { kind: "add", id: top, paperIds: ["gone"] })).toEqual({
      ok: false,
      message: "找不到這篇論文，可能已經在另一台電腦刪掉了",
    });
    await library.close();
  });
});
