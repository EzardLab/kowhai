import { describe, expect, it } from "vitest";
import { titleFromPdfMetadata } from "./pdf-metadata-title";

const none = { titles: [], makers: [] };

describe("titleFromPdfMetadata", () => {
  it("uses a title stored in the PDF", () => {
    expect(titleFromPdfMetadata({ titles: ["Reduced-order models of reactor cooling"], makers: ["pdfTeX-1.40.25"] }, "rom.pdf")).toBe(
      "Reduced-order models of reactor cooling",
    );
  });

  it("tidies spaces", () => {
    expect(titleFromPdfMetadata({ titles: ["  Deep \n learning  "], makers: [] }, "x.pdf")).toBe("Deep learning");
  });

  it("finds nothing in a PDF without a title", () => {
    expect(titleFromPdfMetadata(none, "paper.pdf")).toBeUndefined();
    expect(titleFromPdfMetadata({ titles: ["", "   "], makers: [] }, "paper.pdf")).toBeUndefined();
  });

  it("skips placeholder titles", () => {
    for (const title of ["untitled", "Untitled-1", "Untitled document", "No title", "Title", "Document1", "未命名", "無標題"]) {
      expect(titleFromPdfMetadata({ titles: [title], makers: [] }, "paper.pdf"), title).toBeUndefined();
    }
  });

  it("skips titles that are file names or paths", () => {
    for (const title of ["paper_final_v2.pdf", "Microsoft Word - thesis.docx", "main.tex", "C:\\Users\\me\\draft.doc", "/home/me/draft", "ms_2023_04_final"]) {
      expect(titleFromPdfMetadata({ titles: [title], makers: [] }, "paper.pdf"), title).toBeUndefined();
    }
  });

  it("skips a title that only repeats the file name", () => {
    expect(titleFromPdfMetadata({ titles: ["Learning to rank"], makers: [] }, "Learning_to_rank.pdf")).toBeUndefined();
    expect(titleFromPdfMetadata({ titles: ["learning-to-rank"], makers: [] }, "Learning_to_rank.pdf")).toBeUndefined();
  });

  it("skips a title that is only the name of the program that made the PDF", () => {
    expect(titleFromPdfMetadata({ titles: ["pdfTeX"], makers: ["pdfTeX-1.40.25"] }, "paper.pdf")).toBeUndefined();
    expect(titleFromPdfMetadata({ titles: ["Microsoft® Word for Microsoft 365"], makers: ["Microsoft® Word for Microsoft 365"] }, "paper.pdf")).toBeUndefined();
    expect(titleFromPdfMetadata({ titles: ["LaTeX"], makers: [] }, "paper.pdf")).toBeUndefined();
    expect(titleFromPdfMetadata({ titles: ["Adobe Acrobat 9.0"], makers: [] }, "paper.pdf")).toBeUndefined();
  });

  it("skips titles with no letters or far too long to be a title", () => {
    expect(titleFromPdfMetadata({ titles: ["2023-04-01"], makers: [] }, "paper.pdf")).toBeUndefined();
    expect(titleFromPdfMetadata({ titles: ["word ".repeat(100)], makers: [] }, "paper.pdf")).toBeUndefined();
  });

  it("falls through to the next title when the first does not look like one", () => {
    expect(titleFromPdfMetadata({ titles: ["untitled", "Attention is all you need"], makers: [] }, "paper.pdf")).toBe("Attention is all you need");
  });

  it("keeps short real titles and titles in other scripts", () => {
    expect(titleFromPdfMetadata({ titles: ["AI"], makers: [] }, "paper.pdf")).toBe("AI");
    expect(titleFromPdfMetadata({ titles: ["深度學習的熱流模型"], makers: [] }, "paper.pdf")).toBe("深度學習的熱流模型");
  });
  it("skips template titles that many unrelated PDFs share", () => {
    for (const title of [
      "Paper Title (use style: paper title)",
      "PowerPoint Presentation",
      "PowerPoint-Präsentation",
      "Slide 1",
      "Layout 1",
      "Manuscript",
      "Title",
      "Microsoft Word - Document1",
      "Microsoft PowerPoint - talk",
      "Untitled document",
      "Untitled presentation",
      "Untitled-2",
      "Untitled Document 3",
      "Authors (use style: author)",
      "Presentation1",
      "Article title",
      "Title of the paper",
      "Insert your title here",
      "Paper template",
      "Preparation of Papers for IEEE TRANSACTIONS and JOURNALS (February 2017)",
      "Author Guidelines for 8.5x11-Inch Proceedings Manuscripts",
      "Formatting Instructions For NeurIPS 2024",
      "Instructions for authors",
      "The Name of the Title Is Hope",
      "簡報1",
    ]) {
      expect(titleFromPdfMetadata({ titles: [title], makers: [] }, "paper.pdf"), title).toBeUndefined();
    }
  });

  it("keeps real titles that only contain a template word", () => {
    for (const title of ["Untitled Film Stills and the gaze", "When artists use style transfer on photographs", "Title generation for scientific papers", "Slide-based pathology at scale", "Manuscript tradition in medieval Iceland", "Layout optimisation of offshore wind farms"]) {
      expect(titleFromPdfMetadata({ titles: [title], makers: [] }, "paper.pdf"), title).toBe(title);
    }
  });

  it("turns control characters in a stored title into spaces", () => {
    expect(titleFromPdfMetadata({ titles: ["Gas\u0001plume\u007F dispersion"], makers: [] }, "paper.pdf")).toBe("Gas plume dispersion");
  });

  it("skips titles read in the wrong text encoding", () => {
    for (const title of [
      "Na\uFFFDve Bayes for gas detection",
      "Reduced\u0085order models",
      "CafÃ© culture and diffusion",
      "Ã\u00A0 la carte models",
      "Â\u00A0Deep learning",
      "Itâ€™s about time",
      "æ\u0097¥æ\u009C¬èª\u009E",
      "ç\u0083\u00ADæµ\u0081",
    ]) {
      expect(titleFromPdfMetadata({ titles: [title], makers: [] }, "paper.pdf"), JSON.stringify(title)).toBeUndefined();
    }
  });

  it("keeps titles with letters that look like mojibake on their own", () => {
    for (const title of ["SÃO PAULO flood risk", "Ångström-scale imaging", "Æsthetics of ç and æ", "Façade heat loss"]) {
      expect(titleFromPdfMetadata({ titles: [title], makers: [] }, "paper.pdf"), title).toBe(title);
    }
  });

  it("falls through a garbled title to a clean one", () => {
    expect(titleFromPdfMetadata({ titles: ["CafÃ© culture", "Café culture"], makers: [] }, "paper.pdf")).toBe("Café culture");
  });
});
