import { describe, expect, it } from "vitest";
import { afterAttach, attachFailed, attachPdfLine, showAttachPdf } from "./attach-pdf";

describe("afterAttach", () => {
  it("keeps the file name on success and main's reason on a refusal", () => {
    expect(afterAttach("paper.pdf", { ok: true })).toEqual({ kind: "attached", fileName: "paper.pdf" });
    expect(afterAttach("paper.pdf", { ok: false, message: "這篇已經有另一個 PDF，沒有換掉它" })).toEqual({
      kind: "refused",
      message: "這篇已經有另一個 PDF，沒有換掉它",
    });
  });

  it("turns a failed call into a refusal with its message", () => {
    expect(attachFailed(new Error("ipc closed"))).toEqual({ kind: "refused", message: "ipc closed" });
    expect(attachFailed("boom")).toEqual({ kind: "refused", message: "boom" });
  });
});

describe("attachPdfLine", () => {
  it("says what is happening with the chosen file", () => {
    expect(attachPdfLine({ kind: "idle" })).toBeNull();
    expect(attachPdfLine({ kind: "attaching", fileName: "paper.pdf" })).toBe("正在加入「paper.pdf」…");
    expect(attachPdfLine({ kind: "attached", fileName: "paper.pdf" })).toBe("已加入「paper.pdf」，可以開始閱讀。");
    expect(attachPdfLine({ kind: "refused", message: "書庫裡找不到這篇論文" })).toBe("沒有加入：書庫裡找不到這篇論文");
  });
});

describe("showAttachPdf", () => {
  it("shows for a paper without a PDF, and keeps showing the result after the PDF arrives", () => {
    expect(showAttachPdf(false, { kind: "idle" })).toBe(true);
    expect(showAttachPdf(true, { kind: "idle" })).toBe(false);
    expect(showAttachPdf(true, { kind: "attached", fileName: "paper.pdf" })).toBe(true);
  });
});
