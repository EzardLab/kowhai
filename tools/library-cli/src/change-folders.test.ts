import { describe, expect, it } from "vitest";
import type { AppCall } from "./app-client.ts";
import { isChangeCommand, parseChangeArgs } from "./change-args.ts";
import { changeFolders } from "./change-folders.ts";

const snapshot = {
  papers: [
    { id: "aaaa-1111", csl: { title: "Molten salt" }, doi: "10.5555/Salt" },
    { id: "aaaa-2222", csl: { title: "Tokamak edge" } },
  ],
  collections: [
    { id: "f1", name: "Reactors", paperIds: ["aaaa-1111"] },
    { id: "f2", name: "Methods", parentId: "f1", paperIds: [] },
    { id: "f3", name: "熱流", paperIds: [] },
    { id: "f4", name: "Methods", parentId: "f3", paperIds: [] },
  ],
};

async function run(args: readonly string[], reply: unknown = { ok: true, proposed: 1, skipped: [] }) {
  const parsed = parseChangeArgs(args);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  const sent: unknown[] = [];
  const call = (name: string, input?: unknown): Promise<AppCall> => {
    if (name === "library:list-papers") {
      return Promise.resolve({ ok: true, value: snapshot });
    }
    sent.push({ name, input });
    return Promise.resolve({ ok: true, value: reply });
  };
  return { result: await changeFolders(parsed.command, call), sent };
}

describe("parseChangeArgs", () => {
  it("knows its own commands only", () => {
    expect(["new-folder", "copy", "move", "delete-paper", "delete-folder", "waiting"].every(isChangeCommand)).toBe(true);
    expect(["papers", "remove", "constructor", undefined].some(isChangeCommand)).toBe(false);
  });

  it("says what is missing", () => {
    const refused = [
      ["new-folder", "--reason", "r"],
      ["new-folder", "Two", "words", "--reason", "r"],
      ["new-folder", "A"],
      ["copy", "p", "--reason", "r"],
      ["copy", "--to", "A", "--reason", "r"],
      ["copy", "p", "--from", "A", "--to", "B", "--reason", "r"],
      ["move", "p", "--to", "B", "--reason", "r"],
      ["move", "p", "--from", "A", "--to", "B", "--reason", "r".repeat(501)],
      ["delete-paper", "--reason", "r"],
      ["delete-paper", "p"],
      ["delete-folder", "A", "--to", "B", "--reason", "r"],
      ["waiting", "now"],
    ];
    for (const args of refused) {
      expect(parseChangeArgs(args), args.join(" ")).toMatchObject({ ok: false });
    }
  });
});

describe("changeFolders", () => {
  it("asks for an empty folder inside another and says that nothing has changed yet", async () => {
    const { result, sent } = await run(["new-folder", "Salts", "--in", "reactors", "--reason", "Core papers"]);
    expect(sent).toEqual([{ name: "folders:propose", input: { changes: [{ kind: "create", newFolder: { name: "Salts", parentId: "f1" }, reason: "Core papers" }] } }]);
    expect(result.ok).toBe(true);
    expect(result.text).toContain("Nothing has changed yet");
  });

  it("copies papers by DOI and by the start of an id to a folder given by its path", async () => {
    const { sent } = await run(["copy", "10.5555/salt", "aaaa-2", "--to", "熱流 / Methods", "--reason", "r"]);
    const to = { folderId: "f4" };
    expect(sent).toEqual([
      { name: "folders:propose", input: { changes: [{ kind: "copy", paperId: "aaaa-1111", to, reason: "r" }, { kind: "copy", paperId: "aaaa-2222", to, reason: "r" }] } },
    ]);
  });

  it("moves to a folder that does not exist only with --create", async () => {
    const move = ["move", "aaaa-1111", "--from", "Reactors", "--to", "Reactors / Salts", "--reason", "r"];
    const without = await run(move);
    expect(without.result.ok).toBe(false);
    expect(without.result.text).toContain("--create");
    expect(without.sent).toEqual([]);
    const { sent } = await run([...move, "--create"]);
    expect(sent).toEqual([
      { name: "folders:propose", input: { changes: [{ kind: "move", fromFolderId: "f1", paperId: "aaaa-1111", to: { newFolder: { name: "Salts", parentId: "f1" } }, reason: "r" }] } },
    ]);
  });

  it("asks for more when a folder name or an id fits several", async () => {
    const folder = await run(["copy", "aaaa-1111", "--to", "methods", "--create", "--reason", "r"]);
    expect(folder.result.text).toContain("Reactors / Methods; 熱流 / Methods");
    const paper = await run(["copy", "aaaa", "--to", "Reactors", "--reason", "r"]);
    expect(paper.result.text).toContain("Several papers");
    expect([...folder.sent, ...paper.sent]).toEqual([]);
  });

  it("asks to delete papers and folders, and sends nothing when one of them is unclear", async () => {
    const papers = await run(["delete-paper", "10.5555/salt", "aaaa-2", "--reason", "Duplicates"]);
    expect(papers.sent).toEqual([
      { name: "folders:propose", input: { changes: [{ kind: "delete-paper", paperId: "aaaa-1111", reason: "Duplicates" }, { kind: "delete-paper", paperId: "aaaa-2222", reason: "Duplicates" }] } },
    ]);
    expect(papers.result.text).toContain("Nothing has changed yet");
    const folder = await run(["delete-folder", "Reactors / Methods", "--reason", "Empty"]);
    expect(folder.sent).toEqual([{ name: "folders:propose", input: { changes: [{ kind: "delete-folder", folderId: "f2", reason: "Empty" }] } }]);
    const unclear = await run(["delete-folder", "Reactors", "methods", "--reason", "Empty"]);
    expect(unclear.result.text).toContain("Several folders");
    expect(unclear.sent).toEqual([]);
  });

  it("says which papers were left out", async () => {
    const { result } = await run(["copy", "aaaa-1111", "aaaa-2222", "--to", "Reactors", "--reason", "r"], {
      ok: true,
      proposed: 1,
      skipped: [{ index: 0, reason: "already-in-collection" }],
    });
    expect(result.ok).toBe(true);
    expect(result.text).toContain("aaaa-1111: the paper is already in that folder");
    const none = await run(["new-folder", "Reactors", "--reason", "r"], { ok: true, proposed: 0, skipped: [{ index: 0, reason: "collection-exists" }] });
    expect(none.result.ok).toBe(false);
    expect(none.result.text).toContain("Nothing was asked for");
  });

  it("lists what still waits, with empty folders and moves", async () => {
    const pending = [
      { id: "s1", target: { kind: "new", name: "Salts" }, reason: "r", jobId: "j" },
      { id: "s2", paperId: "aaaa-1111", paperTitle: "Molten salt", fromFolderPath: "Reactors", target: { kind: "existing", folderId: "f3", folderPath: "熱流" }, reason: "r", jobId: "j" },
      { id: "s3", paperId: "aaaa-2222", paperTitle: "Tokamak edge", target: { kind: "delete-paper" }, reason: "r", jobId: "j" },
      { id: "s4", target: { kind: "delete-folder", folderId: "f4", folderPath: "熱流 / Methods", subfolders: 0 }, reason: "r", jobId: "j" },
    ];
    const { result } = await run(["waiting"], pending);
    expect(result.text).toContain("(empty folder)");
    expect(result.text).toContain("Reactors -> 熱流");
    expect(result.text).toContain("delete from the library");
    expect(result.text).toContain("delete 熱流 / Methods");
  });
});
