import { describe, expect, it } from "vitest";
import { collectViews, type AppView } from "./view-registry";

const view = (overrides: Partial<AppView>): AppView => ({
  id: "import",
  label: "匯入",
  section: "library",
  order: 10,
  render: () => null,
  ...overrides,
});

describe("collectViews", () => {
  it("takes the view from each view.tsx module and sorts by section order, then order, then label", () => {
    const views = collectViews({
      "../review/view.tsx": { view: view({ id: "review", label: "待確認", section: "work", order: 5 }) },
      "../import/view.tsx": { view: view({ id: "import", label: "匯入", order: 20 }) },
      "../recent/view.tsx": { view: view({ id: "recent", label: "最近讀過", order: 10 }) },
    });
    expect(views.map((each) => each.id)).toEqual(["recent", "import", "review"]);
  });

  it("refuses a module with no view export", () => {
    expect(() => collectViews({ "../broken/view.tsx": {} })).toThrow("../broken/view.tsx does not export `view`");
  });

  it("refuses a view id that is taken or not a plain lowercase word", () => {
    expect(() => collectViews({ "../a/view.tsx": { view: view({ id: "library" }) } })).toThrow("taken");
    expect(() => collectViews({ "../a/view.tsx": { view: view({ id: "Import Files" }) } })).toThrow("lowercase");
    expect(() =>
      collectViews({ "../a/view.tsx": { view: view({ id: "same" }) }, "../b/view.tsx": { view: view({ id: "same" }) } }),
    ).toThrow("taken");
  });
});
