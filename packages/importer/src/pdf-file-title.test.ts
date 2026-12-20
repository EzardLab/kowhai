import { describe, expect, it } from "vitest";
import { paperFromFileName, paperFromPdfFile, titleFromFileName, untitledPdf } from "./pdf-file-title";

describe("titleFromFileName", () => {
  it("drops the .pdf ending and turns underscores into spaces", () => {
    expect(titleFromFileName("Attention_is_all_you_need.PDF")).toBe("Attention is all you need");
    expect(titleFromFileName("  deep   learning .pdf")).toBe("deep learning");
  });

  it("keeps only the last part of a path", () => {
    expect(titleFromFileName("C:\\papers\\survey.pdf")).toBe("survey");
    expect(titleFromFileName("/home/me/notes on rl.pdf")).toBe("notes on rl");
  });

  it("names a PDF whose file name is empty", () => {
    expect(titleFromFileName(".pdf")).toBe(untitledPdf);
    expect(titleFromFileName("   ")).toBe(untitledPdf);
  });
});

describe("paperFromFileName", () => {
  it("makes an article titled after the file, with no identifiers", () => {
    expect(paperFromFileName("sample-paper.pdf")).toEqual({ csl: { type: "article", title: "sample-paper" } });
  });
});

describe("paperFromPdfFile", () => {
  it("titles the paper with the title stored in the PDF when it looks like one", () => {
    expect(paperFromPdfFile("rom.pdf", { titles: ["Reduced-order models of reactor cooling"], makers: ["pdfTeX-1.40.25"] })).toEqual({
      paper: { csl: { type: "article", title: "Reduced-order models of reactor cooling" } },
      titleFrom: "pdf-metadata",
    });
  });

  it("falls back to the file name when the PDF has no usable title", () => {
    expect(paperFromPdfFile("Learning_to_rank.pdf", { titles: [], makers: [] })).toEqual({
      paper: { csl: { type: "article", title: "Learning to rank" } },
      titleFrom: "file-name",
    });
    expect(paperFromPdfFile("Learning_to_rank.pdf", { titles: ["Untitled", "pdfTeX"], makers: ["pdfTeX-1.40.25"] })).toEqual({
      paper: { csl: { type: "article", title: "Learning to rank" } },
      titleFrom: "file-name",
    });
  });
});
