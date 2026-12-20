import { describe, expect, it } from "vitest";
import { firstRunAiLine, firstRunSteps, shownFirstRunSteps } from "./first-run";

describe("the first-run start", () => {
  it("offers Zotero, a PDF and a DOI or arXiv number, in that order", () => {
    expect(firstRunSteps.map((step) => step.title)).toEqual(["匯入 Zotero", "開啟 PDF", "用 DOI 或 arXiv 加入"]);
  });

  it("sends each action to its existing flow", () => {
    expect(firstRunSteps.map((step) => step.goal)).toEqual([
      { kind: "import", field: "zotero" },
      { kind: "open-pdf" },
      { kind: "import", field: "identifiers" },
    ]);
  });

  it("says that AI claims wait for a person to confirm them", () => {
    expect(firstRunAiLine).toContain("待確認");
    expect(firstRunAiLine).toContain("AI");
  });

  it("keeps only the PDF when the import screen is not there", () => {
    expect(shownFirstRunSteps(false).map((step) => step.id)).toEqual(["open-pdf"]);
    expect(shownFirstRunSteps(true)).toBe(firstRunSteps);
  });

  it("gives each action a unique id for its test hook", () => {
    expect(new Set(firstRunSteps.map((step) => step.id)).size).toBe(firstRunSteps.length);
  });
});
