import { describe, expect, it } from "vitest";
import { citationMenuItems, copyMessage, exportMessage, failureMessage } from "./citation-messages";

describe("what copying says", () => {
  it("names what went onto the clipboard", () => {
    expect(copyMessage("apa", { ok: true, text: "x" })).toEqual({ text: "已複製 APA 引用", failed: false });
    expect(copyMessage("bibtex", { ok: true, text: "x" })).toEqual({ text: "已複製 BibTeX", failed: false });
    expect(copyMessage("quote", { ok: true, text: "x" })).toEqual({ text: "已複製引文和出處", failed: false });
  });

  it("says why nothing was copied", () => {
    expect(copyMessage("apa", { ok: false, message: "書庫裡找不到這篇論文" })).toEqual({ text: "沒有複製：書庫裡找不到這篇論文", failed: true });
    expect(failureMessage(new Error("boom"))).toEqual({ text: "沒有完成：boom", failed: true });
  });
});

describe("what exporting a note says", () => {
  it("names the saved file and stays quiet when cancelled", () => {
    expect(exportMessage({ state: "saved", path: "C:\\notes\\Digital twins.md" })).toEqual({ text: "已把筆記存成 Digital twins.md", failed: false });
    expect(exportMessage({ state: "saved", path: "/home/a/notes.md" })).toEqual({ text: "已把筆記存成 notes.md", failed: false });
    expect(exportMessage({ state: "cancelled" })).toBeNull();
    expect(exportMessage({ state: "failed", message: "disk full" })).toEqual({ text: "沒有匯出：disk full", failed: true });
  });
});

describe("the row menu's citation items", () => {
  it("offers APA and BibTeX under 引用", () => {
    const copied: string[] = [];
    const items = citationMenuItems((style) => {
      copied.push(style);
    });
    expect(items.map((item) => [item.id, item.label, item.section])).toEqual([
      ["copy-apa", "複製 APA 引用", "引用"],
      ["copy-bibtex", "複製 BibTeX", "引用"],
    ]);
    for (const item of items) {
      item.onSelect();
    }
    expect(copied).toEqual(["apa", "bibtex"]);
  });
});
