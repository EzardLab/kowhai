import { addAnnotation, addPaper, ensureMember, openLibrary, paperNote, proposeClaims, startJob, verifyClaim, type CslItem, type Library, type Member, type Paper } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { apaReference, inTextCitation, noteFileName, paperCitation, paperNoteMarkdown, quoteCitation } from "./citations";

const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

function newLibrary(): Library {
  let id = 0;
  return openLibrary(new Y.Doc(), { newId: () => `id-${String((id += 1))}`, now: () => "2026-12-20T00:00:00.000Z" });
}

function withPaper(csl: CslItem, extra: { readonly doi?: string } = {}): { readonly library: Library; readonly paper: Paper; readonly member: Member } {
  const library = newLibrary();
  const member = ensureMember(library, owner);
  if (!member.ok) {
    throw new Error(member.message);
  }
  const added = addPaper(library, owner.id, { csl, ...extra });
  if (!added.ok) {
    throw new Error(added.message);
  }
  return { library, paper: added.value, member: member.value };
}

const attention: CslItem = {
  type: "article-journal",
  title: "Attention is all you need",
  author: [
    { given: "Ashish", family: "Vaswani" },
    { given: "Noam", family: "Shazeer" },
    { given: "Niki", family: "Parmar" },
  ],
  "container-title": "Advances in Neural Information Processing Systems",
  volume: "30",
  issue: "2",
  page: "5998-6008",
  issued: { "date-parts": [[2017, 12]] },
};

describe("APA reference", () => {
  it("lists authors with initials, the year, title, source and DOI link", () => {
    const { paper } = withPaper(attention, { doi: "10.5555/3295222.3295349" });
    expect(apaReference(paper)).toBe(
      "Vaswani, A., Shazeer, N., & Parmar, N. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30(2), 5998–6008. https://doi.org/10.5555/3295222.3295349",
    );
  });

  it("puts the title first when there is no author and writes n.d. without a year", () => {
    const { paper } = withPaper({ type: "report", title: "Annual report", publisher: "Equinor" });
    expect(apaReference(paper)).toBe("Annual report. (n.d.). Equinor.");
  });

  it("keeps hyphenated given names and full Chinese names", () => {
    const { paper } = withPaper({
      type: "article-journal",
      title: "城市與氣候",
      author: [{ given: "Jean-Paul", family: "Sartre" }, { given: "小明", family: "王" }],
      issued: { "date-parts": [[2020]] },
    });
    expect(apaReference(paper)).toBe("Sartre, J.-P., & 王小明. (2020). 城市與氣候.");
  });

  it("does not add a second full stop after a title that ends with a question mark", () => {
    const { paper } = withPaper({ type: "article-journal", title: "Why read?", author: [{ literal: "Kowhai Team" }], issued: { "date-parts": [[2024]] } });
    expect(apaReference(paper)).toBe("Kowhai Team. (2024). Why read?");
  });
});

describe("in-text citation", () => {
  it("names one, two or the first of three or more authors", () => {
    expect(inTextCitation(withPaper({ ...attention, author: [{ given: "Ashish", family: "Vaswani" }] }).paper)).toBe("Vaswani, 2017");
    expect(inTextCitation(withPaper({ ...attention, author: [{ family: "Vaswani" }, { family: "Shazeer" }] }).paper)).toBe("Vaswani & Shazeer, 2017");
    expect(inTextCitation(withPaper(attention).paper)).toBe("Vaswani et al., 2017");
  });

  it("uses the title when there is no author", () => {
    expect(inTextCitation(withPaper({ type: "report", title: "Annual report" }).paper)).toBe("Annual report, n.d.");
  });
});

describe("copying a citation", () => {
  it("gives APA or a BibTeX entry for a paper", () => {
    const { library, paper } = withPaper(attention);
    expect(paperCitation(library, { paperId: paper.id, style: "apa" })).toEqual({ ok: true, text: apaReference(paper) });
    const bibtex = paperCitation(library, { paperId: paper.id, style: "bibtex" });
    expect(bibtex.ok && bibtex.text.startsWith("@article{vaswani2017")).toBe(true);
    expect(bibtex.ok && bibtex.text.includes("author = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki}")).toBe(true);
  });

  it("says so when the paper is gone", () => {
    expect(paperCitation(newLibrary(), { paperId: "missing", style: "apa" })).toEqual({ ok: false, message: "書庫裡找不到這篇論文" });
  });
});

describe("copying a highlight", () => {
  it("quotes the highlighted words with author, year and page", () => {
    const { library, paper } = withPaper(attention);
    const added = addAnnotation(library, owner.id, {
      paperId: paper.id,
      kind: "highlight",
      page: 5,
      rects: [[10, 10, 100, 20]],
      quote: { exact: "based solely on\nattention mechanisms", prefix: "", suffix: "" },
      color: "#ffd400",
    });
    if (!added.ok) {
      throw new Error(added.message);
    }
    expect(quoteCitation(library, added.value.id)).toEqual({ ok: true, text: "\"based solely on attention mechanisms\" (Vaswani et al., 2017, p. 6)" });
  });

  it("refuses a mark with no words", () => {
    const { library, paper } = withPaper(attention);
    const added = addAnnotation(library, owner.id, { paperId: paper.id, kind: "image", page: 0, rects: [[0, 0, 10, 10]], color: "#ffd400" });
    if (!added.ok) {
      throw new Error(added.message);
    }
    expect(quoteCitation(library, added.value.id)).toEqual({ ok: false, message: "這個標註沒有文字可以引用" });
    expect(quoteCitation(library, "missing")).toEqual({ ok: false, message: "書庫裡找不到這個標註" });
  });
});

describe("a paper's note as Markdown", () => {
  it("has the title, the reference, the note, quoted highlights and confirmed claims only", () => {
    const { library, paper, member } = withPaper(attention);
    const note = paperNote(library, paper.id);
    if (note === undefined) {
      throw new Error("The paper has no note");
    }
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText("My own words.")]);
    note.insert(0, [paragraph]);
    const highlight = addAnnotation(library, owner.id, {
      paperId: paper.id,
      kind: "highlight",
      page: 1,
      rects: [[10, 10, 100, 20]],
      quote: { exact: "The dominant sequence models", prefix: "", suffix: "" },
      color: "#ffd400",
      comment: "Good opening.",
    });
    if (!highlight.ok) {
      throw new Error(highlight.message);
    }
    const job = startJob(library, owner.id, { kind: "extract-claims", paperIds: [paper.id] });
    if (!job.ok) {
      throw new Error(job.message);
    }
    const proposed = proposeClaims(library, {
      jobId: job.value.id,
      paperId: paper.id,
      claims: [
        { text: "只用注意力。", page: 0, quote: { exact: "based solely on attention", prefix: "", suffix: "" }, quoteCheck: "matched" },
        { text: "還沒確認的論點。", page: 2, quote: { exact: "not yet", prefix: "", suffix: "" }, quoteCheck: "matched" },
      ],
    });
    if (!proposed.ok) {
      throw new Error(proposed.message);
    }
    const first = proposed.value[0];
    if (first === undefined) {
      throw new Error("No claim was proposed");
    }
    const verified = verifyClaim(library, first, member);
    if (!verified.ok) {
      throw new Error(verified.message);
    }

    const markdown = paperNoteMarkdown(library, paper.id, owner.id);
    expect(markdown).toBe(
      [
        "# Attention is all you need",
        "",
        apaReference(paper),
        "",
        "## 筆記",
        "",
        "My own words.",
        "",
        "## 標註",
        "",
        "> The dominant sequence models",
        ">",
        "> (Vaswani et al., 2017, p. 2)",
        "",
        "Good opening.",
        "",
        "## 已確認的論點",
        "",
        "- 只用注意力。（第 1 頁）",
        "  > based solely on attention",
        "",
      ].join("\n"),
    );
  });

  it("leaves out empty sections", () => {
    const { library, paper } = withPaper(attention);
    expect(paperNoteMarkdown(library, paper.id, owner.id)).toBe(`# Attention is all you need\n\n${apaReference(paper)}\n`);
    expect(paperNoteMarkdown(library, "missing", owner.id)).toBeUndefined();
  });
});

describe("the note's file name", () => {
  it("is the title without characters a file name cannot hold", () => {
    expect(noteFileName(withPaper({ type: "article-journal", title: "A/B: tests?\nfor  <you>" }).paper)).toBe("A B tests for you.md");
    expect(noteFileName(withPaper({ type: "article-journal", title: "???" }).paper)).toBe("note.md");
  });
});
