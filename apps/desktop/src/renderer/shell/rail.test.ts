import { describe, expect, it } from "vitest";
import { libraryPress, railGroups } from "./rail";
import type { AppView } from "./view-registry";

const view = (overrides: Partial<AppView>): AppView => ({
  id: "import",
  label: "匯入",
  section: "library",
  order: 10,
  render: () => null,
  ...overrides,
});

describe("railGroups", () => {
  it("puts the library and reader first, the paused AI views below a divider and versions and sync at the end", () => {
    const groups = railGroups([
      view({ id: "import", label: "匯入", section: "library" }),
      view({ id: "review", label: "待確認", section: "work", icon: "M1 1" }),
      view({ id: "versions", label: "版本", section: "end", detail: "12 個版本" }),
    ]);
    expect(groups.main.map((entry) => entry.id)).toEqual(["library", "reader", "import"]);
    expect(groups.paused.map((entry) => entry.id)).toEqual(["review"]);
    expect(groups.end.map((entry) => entry.id)).toEqual(["versions", "sync"]);
    expect(groups.paused[0]?.icon).toBe("M1 1");
    expect(groups.end[0]?.tip).toBe("12 個版本");
  });

  it("gives a view without its own icon a plain one", () => {
    const groups = railGroups([view({ id: "recent", label: "最近讀過" })]);
    expect(groups.main[2]?.icon).toMatch(/^M/);
  });
});

describe("libraryPress", () => {
  it("goes to the library from another screen", () => {
    expect(libraryPress({ onLibrary: false, narrow: false })).toBe("go");
    expect(libraryPress({ onLibrary: false, narrow: true })).toBe("go");
  });

  it("folds or opens the folders column when pressed again on a wide window", () => {
    expect(libraryPress({ onLibrary: true, narrow: false })).toBe("toggle-column");
  });

  it("opens the folders list over the library on a narrow window", () => {
    expect(libraryPress({ onLibrary: true, narrow: true })).toBe("toggle-popover");
  });
});
