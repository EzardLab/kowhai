import { describe, expect, it } from "vitest";
import { extractButton, extractionLine } from "./claims-extraction";

describe("extractionLine", () => {
  it("says how many claims wait in 任務 and warns about quotes that did not match", () => {
    expect(extractionLine({ ok: true, paperId: "p", proposed: 7, flagged: 0 })).toBe("AI 提出 7 則論點，等你在「任務」確認。");
    expect(extractionLine({ ok: true, paperId: "p", proposed: 7, flagged: 2 })).toBe("AI 提出 7 則論點，等你在「任務」確認。其中 2 則的引文和原文對不上，請特別留意。");
  });

  it("says when the AI found nothing, and passes a failure's message through", () => {
    expect(extractionLine({ ok: true, paperId: "p", proposed: 0, flagged: 0 })).toBe("AI 沒有找到有原文支持的論點。");
    expect(extractionLine({ ok: false, paperId: "p", reason: "no-pdf", message: "這篇論文沒有 PDF，AI 沒有內容可讀。" })).toBe("這篇論文沒有 PDF，AI 沒有內容可讀。");
  });
});

describe("extractButton", () => {
  it("is ready for a paper with a PDF while other jobs run", () => {
    expect(extractButton({ hasPdf: true, status: null })).toEqual({ kind: "ready" });
  });

  it("shows this paper's own job running or queued, and is off only for a reference-only paper", () => {
    expect(extractButton({ hasPdf: true, status: { kind: "running", id: "j" } })).toEqual({ kind: "running-here", id: "j" });
    expect(extractButton({ hasPdf: true, status: { kind: "queued", id: "q", place: 2 } })).toEqual({ kind: "queued-here", id: "q", place: 2 });
    expect(extractButton({ hasPdf: false, status: null })).toEqual({ kind: "disabled", why: "需要 PDF 才能擷取論點。" });
  });
});
