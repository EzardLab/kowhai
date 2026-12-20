import { addMember, listPapers, openLibrary, type Library } from "@kowhai/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { ImportedPaper } from "./csl";
import { addImportedPapers } from "./library-import";
import type { PdfTitleHints } from "./pdf-metadata-title";
import { addImportedPdf, attachFileToPaper, fileAttachRefusal, importedFileRefusal, importedPdfRefusal, paperWithFile, pdfPaperWithGuessedTitle } from "./pdf-library";

function library(): { readonly library: Library; readonly memberId: string } {
  let tick = 0;
  let id = 0;
  const opened = openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, tick++)).toISOString(),
    newId: () => `id-${String(id++).padStart(4, "0")}`,
  });
  const member = addMember(opened, { name: "Ezard", color: "#1F3B2D" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  return { library: opened, memberId: member.value.id };
}

const deepLearning: ImportedPaper = { doi: "10.1038/nature14539", csl: { type: "article-journal", title: "Deep learning" } };
const attention: ImportedPaper = { arxivId: "1706.03762", csl: { type: "article", title: "Attention Is All You Need" } };
const fileA = { sha256: "a".repeat(64), pageCount: 9 };
const fileB = { sha256: "b".repeat(64), pageCount: 11 };

describe("addImportedPdf", () => {
  it("adds a new paper with the file's hash and page count", () => {
    const { library: lib, memberId } = library();
    const outcome = addImportedPdf(lib, memberId, deepLearning, fileA);
    expect(outcome).toMatchObject({ kind: "added", paper: { doi: "10.1038/nature14539", sha256: fileA.sha256, pageCount: 9, addedBy: memberId } });
    expect(listPapers(lib)).toHaveLength(1);
  });

  it("does not add the same file twice, even under another identifier", () => {
    const { library: lib, memberId } = library();
    addImportedPdf(lib, memberId, deepLearning, fileA);
    const again = addImportedPdf(lib, memberId, attention, fileA);
    expect(again).toMatchObject({ kind: "already-in-library", paper: { doi: "10.1038/nature14539" } });
    expect(listPapers(lib)).toHaveLength(1);
  });

  it("attaches the file to a paper imported earlier without one", () => {
    const { library: lib, memberId } = library();
    addImportedPapers(lib, memberId, [deepLearning, attention]);
    const outcome = addImportedPdf(lib, memberId, { ...attention, csl: { type: "article", title: "Attention is all you need (v7)" } }, fileB);
    expect(outcome).toMatchObject({ kind: "attached", paper: { arxivId: "1706.03762", sha256: fileB.sha256, pageCount: 11 } });
    const stored = listPapers(lib);
    expect(stored).toHaveLength(2);
    expect(stored.find((paper) => paper.arxivId === "1706.03762")?.csl.title).toBe("Attention Is All You Need");
  });

  it("leaves a paper that already has another file alone", () => {
    const { library: lib, memberId } = library();
    addImportedPdf(lib, memberId, deepLearning, fileA);
    const outcome = addImportedPdf(lib, memberId, deepLearning, fileB);
    expect(outcome).toMatchObject({ kind: "has-other-file", paper: { sha256: fileA.sha256 } });
    expect(paperWithFile(lib, fileB.sha256)).toBeUndefined();
    expect(paperWithFile(lib, fileA.sha256)?.doi).toBe("10.1038/nature14539");
  });

  it("refuses someone who is not a member", () => {
    const { library: lib } = library();
    expect(addImportedPdf(lib, "stranger", deepLearning, fileA)).toEqual({ kind: "failed", message: "No member stranger" });
    expect(listPapers(lib)).toEqual([]);
  });

  it("keeps one paper per identifier and one paper per file, whatever the order of imports", () => {
    const papers = [deepLearning, attention, { doi: "10.5555/third", csl: { type: "article", title: "Third" } }];
    const files = [fileA, fileB, { sha256: "c".repeat(64), pageCount: 3 }];
    const step = fc.oneof(
      fc.record({ kind: fc.constant("export" as const), paper: fc.integer({ min: 0, max: 2 }) }),
      fc.record({ kind: fc.constant("pdf" as const), paper: fc.integer({ min: 0, max: 2 }), file: fc.integer({ min: 0, max: 2 }) }),
    );
    fc.assert(
      fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
        const { library: lib, memberId } = library();
        for (const item of steps) {
          const paper = papers[item.paper];
          if (paper === undefined) {
            continue;
          }
          if (item.kind === "export") {
            addImportedPapers(lib, memberId, [paper]);
          } else {
            const file = files[item.file];
            if (file !== undefined) {
              addImportedPdf(lib, memberId, paper, file);
            }
          }
        }
        const stored = listPapers(lib);
        const ids = stored.map((paper) => paper.doi ?? paper.arxivId);
        expect(new Set(ids).size).toBe(ids.length);
        const hashes = stored.flatMap((paper) => (paper.sha256 === undefined ? [] : [paper.sha256]));
        expect(new Set(hashes).size).toBe(hashes.length);
      }),
    );
  });
});

describe("attachFileToPaper", () => {
  it("gives a paper without a PDF the chosen file and its page count", () => {
    const { library: lib, memberId } = library();
    const [paper] = addImportedPapers(lib, memberId, [deepLearning]).added;
    const outcome = attachFileToPaper(lib, paper?.id ?? "", fileA);
    expect(outcome).toMatchObject({ kind: "attached", paper: { doi: "10.1038/nature14539", sha256: fileA.sha256, pageCount: 9 } });
    expect(paperWithFile(lib, fileA.sha256)?.id).toBe(paper?.id);
  });

  it("says so when the paper already has this file", () => {
    const { library: lib, memberId } = library();
    const added = addImportedPdf(lib, memberId, deepLearning, fileA);
    const id = added.kind === "added" ? added.paper.id : "";
    expect(attachFileToPaper(lib, id, fileA)).toMatchObject({ kind: "already-attached", paper: { id } });
  });

  it("keeps a paper's other PDF", () => {
    const { library: lib, memberId } = library();
    const added = addImportedPdf(lib, memberId, deepLearning, fileA);
    const id = added.kind === "added" ? added.paper.id : "";
    expect(attachFileToPaper(lib, id, fileB)).toMatchObject({ kind: "has-other-file", paper: { sha256: fileA.sha256 } });
    expect(paperWithFile(lib, fileB.sha256)).toBeUndefined();
  });

  it("does not put a file on a second paper", () => {
    const { library: lib, memberId } = library();
    addImportedPdf(lib, memberId, deepLearning, fileA);
    const [other] = addImportedPapers(lib, memberId, [attention]).added;
    expect(attachFileToPaper(lib, other?.id ?? "", fileA)).toMatchObject({ kind: "file-on-other-paper", paper: { doi: "10.1038/nature14539" } });
    expect(listPapers(lib).find((paper) => paper.id === other?.id)?.sha256).toBeUndefined();
  });

  it("reports a paper that is not in the library", () => {
    const { library: lib } = library();
    expect(attachFileToPaper(lib, "missing", fileA)).toEqual({ kind: "not-in-library" });
  });
});

describe("fileAttachRefusal", () => {
  it("says nothing when the file can go on the paper, and names the reason when it cannot, without changing the library", () => {
    const { library: lib, memberId } = library();
    const [bare] = addImportedPapers(lib, memberId, [attention]).added;
    const withFile = addImportedPdf(lib, memberId, deepLearning, fileA);
    const holderId = withFile.kind === "added" ? withFile.paper.id : "";
    expect(fileAttachRefusal(lib, bare?.id ?? "", fileB.sha256)).toBeUndefined();
    expect(fileAttachRefusal(lib, bare?.id ?? "", fileA.sha256)).toMatchObject({ kind: "file-on-other-paper" });
    expect(fileAttachRefusal(lib, holderId, fileB.sha256)).toMatchObject({ kind: "has-other-file" });
    expect(fileAttachRefusal(lib, holderId, fileA.sha256)).toMatchObject({ kind: "already-attached" });
    expect(fileAttachRefusal(lib, "missing", fileA.sha256)).toEqual({ kind: "not-in-library" });
    expect(paperWithFile(lib, fileB.sha256)).toBeUndefined();
  });
});

describe("importedPdfRefusal", () => {
  it("says nothing when the PDF can be added, and why when it cannot, without changing the library", () => {
    const { library: lib, memberId } = library();
    expect(importedPdfRefusal(lib, memberId, deepLearning, fileA.sha256)).toBeUndefined();
    addImportedPdf(lib, memberId, deepLearning, fileA);
    expect(importedPdfRefusal(lib, memberId, attention, fileA.sha256)).toMatchObject({ kind: "already-in-library", paper: { doi: "10.1038/nature14539" } });
    expect(importedPdfRefusal(lib, memberId, deepLearning, fileB.sha256)).toMatchObject({ kind: "has-other-file" });
    expect(importedPdfRefusal(lib, "nobody", attention, fileB.sha256)).toMatchObject({ kind: "failed" });
    expect(listPapers(lib)).toHaveLength(1);
  });
});

describe("importedFileRefusal", () => {
  it("finds the paper the way attachImportedFile does and changes nothing", () => {
    const { library: lib, memberId } = library();
    addImportedPapers(lib, memberId, [attention]);
    expect(importedFileRefusal(lib, attention, fileB.sha256)).toBeUndefined();
    expect(importedFileRefusal(lib, deepLearning, fileB.sha256)).toEqual({ kind: "not-in-library" });
    addImportedPdf(lib, memberId, deepLearning, fileA);
    expect(importedFileRefusal(lib, attention, fileA.sha256)).toMatchObject({ kind: "file-on-other-paper" });
    expect(importedFileRefusal(lib, deepLearning, fileB.sha256)).toMatchObject({ kind: "has-other-file" });
    expect(importedFileRefusal(lib, deepLearning, fileA.sha256)).toMatchObject({ kind: "already-attached" });
    expect(paperWithFile(lib, fileB.sha256)).toBeUndefined();
  });
});

describe("pdfPaperWithGuessedTitle", () => {
  function addGuessed(lib: Library, memberId: string, fileName: string, hints: PdfTitleHints, file: { readonly sha256: string; readonly pageCount: number }) {
    const titled = pdfPaperWithGuessedTitle(lib, memberId, fileName, hints, file.sha256);
    return { titleFrom: titled.titleFrom, outcome: addImportedPdf(lib, memberId, titled.paper, file) };
  }

  const noHints = { titles: [], makers: [] };
  const fileC = { sha256: "c".repeat(64), pageCount: 4 };

  it("adds two PDFs that carry the same template title as separate papers", () => {
    const { library: lib, memberId } = library();
    const template = { titles: ["Paper Title (use style: paper title)"], makers: ["Microsoft® Word for Microsoft 365"] };
    const first = addGuessed(lib, memberId, "gas_dispersion.pdf", template, fileA);
    const second = addGuessed(lib, memberId, "wind_loads.pdf", template, fileB);
    expect(first).toMatchObject({ titleFrom: "file-name", outcome: { kind: "added", paper: { csl: { title: "gas dispersion" } } } });
    expect(second).toMatchObject({ titleFrom: "file-name", outcome: { kind: "added", paper: { csl: { title: "wind loads" } } } });
    expect(listPapers(lib)).toHaveLength(2);
  });

  it("names a PDF after its file when its stored title matches a paper that has another file", () => {
    const { library: lib, memberId } = library();
    const shared = { titles: ["Quarterly progress notes"], makers: [] };
    const first = addGuessed(lib, memberId, "notes_march.pdf", shared, fileA);
    const second = addGuessed(lib, memberId, "notes_june.pdf", shared, fileB);
    expect(first).toMatchObject({ titleFrom: "pdf-metadata", outcome: { kind: "added", paper: { csl: { title: "Quarterly progress notes" } } } });
    expect(second).toMatchObject({ titleFrom: "file-name", outcome: { kind: "added", paper: { csl: { title: "notes june" } } } });
    expect(listPapers(lib).map((paper) => paper.sha256).sort()).toEqual([fileA.sha256, fileB.sha256]);
  });

  it("still attaches a PDF to a paper without a file that has its stored title", () => {
    const { library: lib, memberId } = library();
    addImportedPapers(lib, memberId, [{ csl: { type: "article", title: "Quarterly progress notes" } }]);
    const outcome = addGuessed(lib, memberId, "notes_march.pdf", { titles: ["Quarterly progress notes"], makers: [] }, fileA);
    expect(outcome).toMatchObject({ titleFrom: "pdf-metadata", outcome: { kind: "attached", paper: { sha256: fileA.sha256 } } });
    expect(listPapers(lib)).toHaveLength(1);
  });

  it("names a PDF after its file when it has no usable stored title", () => {
    const { library: lib, memberId } = library();
    expect(addGuessed(lib, memberId, "Learning_to_rank.pdf", noHints, fileC)).toMatchObject({
      titleFrom: "file-name",
      outcome: { kind: "added", paper: { csl: { title: "Learning to rank" } } },
    });
  });

  it("reports the same file as already in the library", () => {
    const { library: lib, memberId } = library();
    addGuessed(lib, memberId, "a.pdf", noHints, fileA);
    expect(addGuessed(lib, memberId, "b.pdf", noHints, fileA)).toMatchObject({ outcome: { kind: "already-in-library" } });
    expect(listPapers(lib)).toHaveLength(1);
  });
});
