import { describe, expect, it } from "vitest";
import { extractButton, extractionLine } from "./claims-extraction";

describe("extractionLine", () => {
  it("says how many claims wait in 待確認 and warns about quotes that did not match", () => {
    expect(extractionLine({ ok: true, paperId: "p", proposed: 7, flagged: 0 })).toBe("AI 提出 7 則論點，等你在「待確認」確認。");
    expect(extractionLine({ ok: true, paperId: "p", proposed: 7, flagged: 2 })).toBe("AI 提出 7 則論點，等你在「待確認」確認。其中 2 則的引文和原文對不上，請特別留意。");
  });

  it("says when the AI found nothing, and passes a failure's message through", () => {
    expect(extractionLine({ ok: true, paperId: "p", proposed: 0, flagged: 0 })).toBe("AI 沒有找到有原文支持的論點。");
    expect(extractionLine({ ok: false, paperId: "p", reason: "no-pdf", message: "這篇論文沒有 PDF，AI 沒有內容可讀。" })).toBe("這篇論文沒有 PDF，AI 沒有內容可讀。");
  });
});

describe("extractButton", () => {
  it("is ready for a paper with a PDF when nothing runs", () => {
    expect(extractButton({ hasPdf: true, running: null, paperId: "p" })).toEqual({ kind: "ready" });
  });

  it("shows the running state on the paper being read, and is off for a reference-only paper or while another paper runs", () => {
    expect(extractButton({ hasPdf: true, running: "p", paperId: "p" })).toEqual({ kind: "running-here" });
    expect(extractButton({ hasPdf: false, running: null, paperId: "p" })).toEqual({ kind: "disabled", why: "需要 PDF 才能擷取論點。" });
    expect(extractButton({ hasPdf: true, running: "q", paperId: "p" })).toEqual({ kind: "disabled", why: "AI 正在擷取另一篇論文的論點。" });
  });
});
