import {
  addPaper,
  ensureMember,
  listClaims,
  openLibrary,
  proposeClaims,
  rejectClaim,
  startJob,
  verifyClaim,
  type Annotation,
  type Claim,
  type Library,
  type Member,
  type Paper,
} from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { annotationQuoteContent, annotationText, claimQuoteContent, pageLabel, paperByline, quotableClaims } from "./notes-model";

const paper = (csl: Paper["csl"]): Paper => ({ id: "p", csl, addedBy: "owner", addedAt: "2026-12-13T00:00:00.000Z" });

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

describe("paperByline", () => {
  it("names up to two authors, then the first with 等, and the year", () => {
    expect(paperByline(paper({ type: "article", title: "T", author: [{ family: "Lin" }], issued: { "date-parts": [[2025, 3]] } }))).toBe("Lin · 2025");
    expect(paperByline(paper({ type: "article", title: "T", author: [{ family: "Lin" }, { literal: "IAEA" }] }))).toBe("Lin、IAEA");
    expect(paperByline(paper({ type: "article", title: "T", author: [{ family: "A" }, { family: "B" }, { family: "C" }] }))).toBe("A 等");
    expect(paperByline(paper({ type: "article", title: "T", author: "not a list", issued: "2025" }))).toBe("");
  });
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

function claimLibrary(texts: readonly string[]): { readonly library: Library; readonly claims: Claim<"pending">[]; readonly owner: Member } {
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
  return { library, claims: proposed.value, owner: owner.value };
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

  it("offers only claims a person confirmed, and counts the ones still waiting", () => {
    const { library, claims, owner } = claimLibrary(["one", "two", "three", "four", "five"]);
    const [one, , three, , five] = claims;
    if (one === undefined || three === undefined || five === undefined) {
      throw new Error("expected five claims");
    }
    verifyClaim(library, one, owner);
    rejectClaim(library, three, owner, "not in the paper");
    verifyClaim(library, five, owner, { text: "five, reworded" });
    const quotable = quotableClaims(listClaims(library));
    expect(quotable.confirmed.map((claim) => claim.text)).toEqual(["one", "five, reworded"]);
    expect(quotable.waiting).toBe(2);
    expect(quotableClaims([])).toEqual({ confirmed: [], waiting: 0 });
  });
});
