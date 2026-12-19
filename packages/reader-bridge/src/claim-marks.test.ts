import { describe, expect, it } from "vitest";
import type { PageLayout } from "./anchor";
import { createClaimMarks, isClaimReaderId, type ClaimMark, type ClaimMarkSurface } from "./claim-marks";

const line = (str: string, y: number) => ({ str, hasEOL: true, x: 50, y, width: str.length * 5, height: 12 });

const pages: readonly PageLayout[] = [
  { items: [line("Kowhai library.", 700)] },
  { items: [line("People and agents read papers together.", 690)] },
];

const claim = (id: string, exact: string, change: Partial<ClaimMark> = {}): ClaimMark => ({
  id,
  page: 1,
  quote: { exact, prefix: "", suffix: "" },
  color: "#4f7a40",
  comment: `about ${exact}`,
  authorName: "AI",
  createdAt: "2026-12-19T00:00:00.000Z",
  ...change,
});

function surface(change: Partial<ClaimMarkSurface> = {}) {
  const set: unknown[][] = [];
  const unset: string[][] = [];
  const marks = createClaimMarks({
    pageCount: () => Promise.resolve(pages.length),
    pageLayout: (page) => Promise.resolve(pages[page]),
    setAnnotations: (annotations) => set.push([...annotations]),
    unsetAnnotations: (ids) => unset.push([...ids]),
    ...change,
  });
  return { marks, set, unset };
}

describe("createClaimMarks", () => {
  it("underlines a claim's source words as a read-only mark", async () => {
    const { marks, set } = surface();
    expect(await marks.show([claim("c1", "agents read")])).toEqual(new Set());
    expect(set).toEqual([
      [
        expect.objectContaining({
          type: "underline",
          readOnly: true,
          text: "agents read",
          comment: "about agents read",
          authorName: "AI",
          position: { pageIndex: 1, rects: [[105, 687.516, 160, 698.616]] },
        }),
      ],
    ]);
    expect(isClaimReaderId(marks.readerIdFor("c1") ?? "")).toBe(true);
  });

  it("reports the claims whose words are on no page and draws nothing for them", async () => {
    const { marks, set } = surface();
    expect(await marks.show([claim("c1", "never written")])).toEqual(new Set(["c1"]));
    expect(set).toEqual([]);
    expect(marks.readerIdFor("c1")).toBeUndefined();
  });

  it("redraws only what changed and takes away a claim that is gone", async () => {
    const { marks, set, unset } = surface();
    await marks.show([claim("c1", "agents read"), claim("c2", "papers together")]);
    await marks.show([claim("c1", "agents read"), claim("c2", "papers together")]);
    expect(set).toHaveLength(1);
    const c1 = marks.readerIdFor("c1");
    await marks.show([claim("c2", "papers together", { comment: "confirmed" })]);
    expect(set.at(-1)).toEqual([expect.objectContaining({ id: marks.readerIdFor("c2"), comment: "confirmed" })]);
    expect(unset).toEqual([[c1]]);
    expect(marks.readerIdFor("c1")).toBeUndefined();
  });

  it("lets the newest list win when an older one is still being placed", async () => {
    const { marks, set } = surface();
    const older = marks.show([claim("c1", "agents read")]);
    const newer = marks.show([claim("c2", "papers together")]);
    expect(await older).toBeUndefined();
    expect(await newer).toEqual(new Set());
    expect(set).toEqual([[expect.objectContaining({ text: "papers together" })]]);
  });

  it("says nothing is missing when the PDF cannot be read", async () => {
    const { marks, set } = surface({ pageCount: () => Promise.resolve(undefined) });
    expect(await marks.show([claim("c1", "agents read")])).toBeUndefined();
    expect(set).toEqual([]);
  });
});
