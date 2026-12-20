import { describe, expect, it } from "vitest";
import type { ClassifySuggestion } from "../../shared/classify";
import { deletionNote, groupSuggestions, paperCount, suggestionTitle } from "./classify-view";

const suggestion = (id: string, target: ClassifySuggestion["target"], paperTitle = `Paper ${id}`): ClassifySuggestion => ({ id, paperId: `p-${id}`, paperTitle, target, reason: `reason ${id}`, jobId: "j1" });

describe("folder suggestion groups", () => {
  it("groups suggestions by target folder, existing folders by path first, new folders after with their parent path", () => {
    const groups = groupSuggestions([
      suggestion("1", { kind: "existing", folderId: "f2", folderPath: "Reactors / Fusion" }),
      suggestion("2", { kind: "new", name: "Plasma", parentId: "f2", parentPath: "Reactors / Fusion" }),
      suggestion("3", { kind: "existing", folderId: "f1", folderPath: "Reactors" }),
      suggestion("4", { kind: "existing", folderId: "f2", folderPath: "Reactors / Fusion" }),
      suggestion("5", { kind: "new", name: "plasma", parentId: "f2", parentPath: "Reactors / Fusion" }),
      suggestion("6", { kind: "new", name: "Safety" }),
    ]);
    expect(groups.map((group) => [group.label, group.isNew, group.items.map((item) => item.id)])).toEqual([
      ["Reactors", false, ["3"]],
      ["Reactors / Fusion", false, ["1", "4"]],
      ["Reactors / Fusion / Plasma", true, ["2", "5"]],
      ["Safety", true, ["6"]],
    ]);
    expect(new Set(groups.map((group) => group.key)).size).toBe(4);
  });

  it("puts an empty folder and a paper for it in one group, and counts only papers", () => {
    const target = { kind: "new", name: "Plasma" } as const;
    const groups = groupSuggestions([{ id: "0", target, reason: "r", jobId: "j1" }, suggestion("1", target)]);
    expect(groups.map((group) => [group.items.length, paperCount(group.items)])).toEqual([[2, 1]]);
  });

  it("puts deletions last in groups of their own and says what goes with them", () => {
    const folder = (id: string, subfolders: number): ClassifySuggestion => ({ id, target: { kind: "delete-folder", folderId: id, folderPath: `Old / ${id}`, subfolders }, reason: "r", jobId: "j1" });
    const groups = groupSuggestions([suggestion("1", { kind: "delete-paper" }), folder("a", 0), folder("b", 2), suggestion("2", { kind: "new", name: "Safety" })]);
    expect(groups.map((group) => group.deletes)).toEqual([false, true, true]);
    const titles = new Map(groups.map((group) => [group.label, group.items.map(suggestionTitle)]));
    expect(titles.get("刪除論文")).toEqual(["Paper 1"]);
    expect(titles.get("刪除資料夾")).toEqual(["Old / a", "Old / b"]);
    expect(deletionNote(folder("b", 2))).toContain("2 個子資料夾");
    expect(deletionNote(folder("a", 0))).not.toContain("子資料夾");
    expect(deletionNote(suggestion("2", { kind: "new", name: "Safety" }))).toBeUndefined();
  });

  it("gives no groups for no suggestions", () => {
    expect(groupSuggestions([])).toEqual([]);
  });
});
