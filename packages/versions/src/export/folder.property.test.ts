import { addAnnotation, addMember, addPaper, listPapers, paperNote, type Library } from "@kowhai/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { testLibrary, writeNote } from "../testing/library";
import { checkExportFolder } from "./check";
import { exportLibrary } from "./folder";

const text = fc.string({ unit: fc.constantFrom("a", "Z", " ", "{", "}", "\\", "&", "%", "$", "#", "_", "^", "~", "é", "反", "*", "`", "[", "\n", "|", ":", "-", "'", '"'), minLength: 1, maxLength: 20 });
const name = fc.record({ family: text, given: fc.option(text, { nil: undefined }) }, { requiredKeys: ["family"] });
const cslType = fc.constantFrom("article-journal", "paper-conference", "book", "chapter", "thesis", "report", "article", "webpage", "unknown-type");

const paperInput = fc.record({
  type: cslType,
  title: text.filter((value) => value.trim() !== ""),
  authors: fc.array(name, { maxLength: 3 }),
  year: fc.option(fc.integer({ min: 1900, max: 2030 }), { nil: undefined }),
  container: fc.option(text, { nil: undefined }),
  note: fc.option(text, { nil: undefined }),
  annotations: fc.array(fc.record({ member: fc.nat(2), comment: text, team: fc.boolean() }), { maxLength: 3 }),
});

type PaperInput = typeof paperInput extends fc.Arbitrary<infer T> ? T : never;

function fill(library: Library, inputs: readonly PaperInput[]): string[] {
  const members = ["Ezard", "Mia", "陳"].map((who, index) => addMember(library, { name: who, color: ["#F2B705", "#1F3B2D", "#FAF6EC"][index] ?? "#000000" }));
  const ids = members.map((member) => (member.ok ? member.value.id : ""));
  for (const input of inputs) {
    const csl: Record<string, unknown> = { type: input.type, title: input.title, author: input.authors };
    if (input.year !== undefined) {
      csl["issued"] = { "date-parts": [[input.year]] };
    }
    if (input.container !== undefined) {
      csl["container-title"] = input.container;
    }
    const added = addPaper(library, ids[0] ?? "", { csl: { type: input.type, title: input.title, ...csl } });
    if (!added.ok) {
      continue;
    }
    if (input.note !== undefined) {
      const note = paperNote(library, added.value.id);
      if (note !== undefined) {
        writeNote(note, [{ name: "paragraph", text: input.note }]);
      }
    }
    for (const annotation of input.annotations) {
      addAnnotation(library, ids[annotation.member] ?? "", {
        paperId: added.value.id,
        kind: "note",
        page: 0,
        rects: [],
        color: "#F2B705",
        comment: annotation.comment,
        visibility: annotation.team ? "team" : "private",
      });
    }
  }
  return ids;
}

describe("exported folders", () => {
  it("always pass the folder check and keep every paper, in 300 random libraries", () => {
    fc.assert(
      fc.property(fc.array(paperInput, { maxLength: 8 }), (inputs) => {
        const library = testLibrary();
        const ids = fill(library, inputs);
        const files = exportLibrary(library, { viewerId: ids[0] ?? "" });
        expect(checkExportFolder(files)).toEqual({ ok: true });
        expect([...files.keys()].filter((path) => path.endsWith("/metadata.json"))).toHaveLength(listPapers(library).length);
      }),
      { numRuns: 300 },
    );
  });

  it("are the same on two devices after they sync", () => {
    fc.assert(
      fc.property(fc.array(paperInput, { maxLength: 4 }), fc.array(paperInput, { maxLength: 4 }), (left, right) => {
        const a = testLibrary("a");
        const b = testLibrary("b");
        fill(a, left);
        fill(b, right);
        Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
        Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
        expect(exportLibrary(a, { viewerId: "a-1" })).toEqual(exportLibrary(b, { viewerId: "a-1" }));
      }),
      { numRuns: 100 },
    );
  });
});
