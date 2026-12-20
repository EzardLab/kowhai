import { describe, expect, it } from "vitest";
import { paperFromFileName, titleFromFileName, untitledPdf } from "./pdf-file-title";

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
