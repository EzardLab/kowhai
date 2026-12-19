import {
  addPaper,
  ensureMember,
  openLibrary,
  paperNote,
  proposeClaims,
  startJob,
  type Annotation,
  type Claim,
  type Library,
} from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { annotationQuoteContent, annotationText, claimQuoteContent, pageLabel, papersWithNotes } from "./notes-model";

const annotation = (fields: Partial<Annotation>): Annotation => ({
  id: "a-1",
  paperId: "p",
  kind: "highlight",
  page: 2,
  rects: [],
  color: "#F2B705",
  comment: "",
  visibility: "team",
  authorId: "owner",
  createdAt: "2026-12-13T00:00:00.000Z",
  updatedAt: "2026-12-13T00:00:00.000Z",
  replies: [],
  ...fields,
});

describe("annotation quotes", () => {
  it("uses the quoted text, then the comment, then the page", () => {
    expect(annotationText(annotation({ quote: { exact: " the twin tracks the core ", prefix: "", suffix: "" } }))).toBe("the twin tracks the core");
    expect(annotationText(annotation({ comment: "看這段" }))).toBe("看這段");
    expect(annotationText(annotation({}))).toBe("第 3 頁的標註");
    expect(pageLabel(0)).toBe("第 1 頁");
  });

  it("builds a quote block that keeps the annotation id and page", () => {
    expect(annotationQuoteContent(annotation({ quote: { exact: "quoted", prefix: "", suffix: "" } }))).toEqual({
      type: "annotationQuote",
      attrs: { annotationId: "a-1", page: 2 },
      content: [{ type: "text", text: "quoted" }],
    });
  });
});

function claimLibrary(texts: readonly string[]): { readonly library: Library; readonly claims: Claim<"pending">[]; readonly paperId: string } {
  let next = 0;
  const library = openLibrary(new Y.Doc(), { now: () => "2026-12-13T00:00:00.000Z", newId: () => `id-${String((next += 1))}` });
  const owner = ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" });
  if (!owner.ok) {
    throw new Error(owner.message);
  }
  const added = addPaper(library, owner.value.id, { csl: { type: "article-journal", title: "Twin" } });
  if (!added.ok) {
    throw new Error(added.message);
  }
  const job = startJob(library, owner.value.id, { kind: "extract-claims", paperIds: [added.value.id] });
  if (!job.ok) {
    throw new Error(job.message);
  }
  const quote = { exact: "the twin tracks the core temperature", prefix: "", suffix: "" };
  const proposed = proposeClaims(library, { jobId: job.value.id, paperId: added.value.id, claims: texts.map((text) => ({ text, page: 5, quote })) });
  if (!proposed.ok) {
    throw new Error(proposed.message);
  }
  return { library, claims: proposed.value, paperId: added.value.id };
}

describe("claim quotes", () => {
  it("builds a quote block that keeps the claim id and 0-based page", () => {
    const { claims } = claimLibrary([" 模型追得上溫度 "]);
    const [first] = claims;
    if (first === undefined) {
      throw new Error("expected a claim");
    }
    expect(claimQuoteContent(first)).toEqual({
      type: "claimQuote",
      attrs: { claimId: first.id, page: 5 },
      content: [{ type: "text", text: "模型追得上溫度" }],
    });
  });
});

describe("papersWithNotes", () => {
  it("names the papers whose note has text, not the ones with an empty paragraph", () => {
    const { library, paperId } = claimLibrary(["one"]);
    expect([...papersWithNotes(library)]).toEqual([]);
    const paragraph = new Y.XmlElement("paragraph");
    paperNote(library, paperId)?.insert(0, [paragraph]);
    expect([...papersWithNotes(library)]).toEqual([]);
    paragraph.insert(0, [new Y.XmlText("worth a second look")]);
    expect([...papersWithNotes(library)]).toEqual([paperId]);
  });
});
