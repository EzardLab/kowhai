import { describe, expect, it } from "vitest";
import type { ClassifySuggestion } from "../../shared/classify";
import { groupSuggestions } from "./classify-view";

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

  it("gives no groups for no suggestions", () => {
    expect(groupSuggestions([])).toEqual([]);
  });
});
