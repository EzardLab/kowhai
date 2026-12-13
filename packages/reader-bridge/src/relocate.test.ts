import { describe, expect, it } from "vitest";
import type { StoredAnnotation } from "./convert";
import { annotationsNeedingRelocation } from "./relocate";

const pages = ["Kowhai library. People and agents read papers together.", "Second page about   claims\nand evidence."];

function stored(id: string, page: number, exact: string | undefined): StoredAnnotation {
  const rect: StoredAnnotation["rects"][number] = [54, 445.6, 91.1, 455.4];
  const base = { id, page, rects: [rect], color: "#ffd400", comment: "", authorId: "m1", createdAt: "t", updatedAt: "t" };
  return exact === undefined ? { ...base, kind: "note" } : { ...base, kind: "highlight", quote: { exact, prefix: "", suffix: "" } };
}

const pageText = (page: number) => Promise.resolve(pages[page] ?? "");

describe("annotationsNeedingRelocation", () => {
  it("keeps annotations whose quote is still on their page, even across line breaks and spacing", async () => {
    const lost = await annotationsNeedingRelocation([stored("a", 0, "People and agents read"), stored("b", 1, "claims and evidence")], pageText);
    expect([...lost]).toEqual([]);
  });

  it("marks annotations whose quote is gone from their page or whose page no longer exists", async () => {
    const lost = await annotationsNeedingRelocation([stored("a", 0, "claims and evidence"), stored("b", 5, "People"), stored("c", 0, "Kowhai")], pageText);
    expect([...lost].sort()).toEqual(["a", "b"]);
  });

  it("does not mark notes without a quote or pages whose text cannot be read", async () => {
    const lost = await annotationsNeedingRelocation([stored("n", 0, undefined), stored("u", 0, "missing words")], () => Promise.resolve(undefined));
    expect([...lost]).toEqual([]);
  });
});
