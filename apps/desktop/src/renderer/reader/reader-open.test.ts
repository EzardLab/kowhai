import { describe, expect, it } from "vitest";
import { storedPaperNotice } from "./reader-open";

describe("storedPaperNotice", () => {
  it("says why a paper's PDF could not be opened", () => {
    expect(storedPaperNotice({ kind: "no-pdf", title: "Digital twins" })).toBe("「Digital twins」還沒有 PDF，請開啟它的 PDF 檔。");
    expect(storedPaperNotice({ kind: "not-here", title: "Digital twins" })).toContain("還沒同步到這台電腦");
    expect(storedPaperNotice({ kind: "unknown" })).toBe("書庫裡找不到這篇論文。");
  });
});
