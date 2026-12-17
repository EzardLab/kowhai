import { addAnnotation, addPaper, ensureMember, openLibrary, paperNote, removePaper, type Library, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isNoteOnlyEdit, notePrefix } from "./note-edits";

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function library(doc: Y.Doc, prefix: string): Library {
  let id = 0;
  return openLibrary(doc, { now: () => "2026-12-13T00:00:00.000Z", newId: () => `${prefix}-${String(++id)}` });
}

function setup(): { main: Library; mirror: Library; paperId: string } {
  const main = library(new Y.Doc(), "m");
  const owner = value(ensureMember(main, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paper = value(addPaper(main, owner.id, { csl: { type: "article-journal", title: "Digital twins" } }));
  const mirrorDoc = new Y.Doc();
  Y.applyUpdate(mirrorDoc, Y.encodeStateAsUpdate(main.doc));
  return { main, mirror: library(mirrorDoc, "r"), paperId: paper.id };
}

function capture(doc: Y.Doc, edit: () => void): Uint8Array {
  const updates: Uint8Array[] = [];
  const listener = (update: Uint8Array): void => {
    updates.push(update);
  };
  doc.on("update", listener);
  doc.transact(edit);
  doc.off("update", listener);
  return Y.mergeUpdates(updates);
}

function note(target: Library, paperId: string): Y.XmlFragment {
  const fragment = paperNote(target, paperId);
  if (fragment === undefined) {
    throw new Error("No note");
  }
  return fragment;
}

function paragraph(text: string): Y.XmlElement {
  const element = new Y.XmlElement("paragraph");
  element.insert(0, [new Y.XmlText(text)]);
  return element;
}

function firstText(fragment: Y.XmlFragment): Y.XmlText {
  const element = fragment.get(0);
  const text = element instanceof Y.XmlElement ? element.get(0) : undefined;
  if (!(text instanceof Y.XmlText)) {
    throw new Error("No text");
  }
  return text;
}

function accept(main: Library, update: Uint8Array): void {
  expect(isNoteOnlyEdit(main.doc, update)).toBe(true);
  Y.applyUpdate(main.doc, update);
}

describe("isNoteOnlyEdit", () => {
  it("names notes the way core does", () => {
    const { main, paperId } = setup();
    const fragment = note(main, paperId);
    expect(main.doc.share.get(`${notePrefix}${paperId}`)).toBe(fragment);
  });

  it("accepts new paragraphs, typing, formatting and deleting inside a paper's note", () => {
    const { main, mirror, paperId } = setup();
    accept(main, capture(mirror.doc, () => {
      note(mirror, paperId).insert(0, [paragraph("hello"), paragraph("second")]);
    }));
    accept(main, capture(mirror.doc, () => {
      firstText(note(mirror, paperId)).insert(5, " world");
    }));
    accept(main, capture(mirror.doc, () => {
      firstText(note(mirror, paperId)).format(0, 5, { bold: true });
    }));
    accept(main, capture(mirror.doc, () => {
      firstText(note(mirror, paperId)).delete(0, 6);
      note(mirror, paperId).delete(1, 1);
    }));
    accept(main, capture(mirror.doc, () => {
      note(mirror, paperId).get(0);
      const quote = new Y.XmlElement("annotationQuote");
      quote.setAttribute("annotationId", "a-1");
      quote.insert(0, [new Y.XmlText("quoted")]);
      note(mirror, paperId).insert(1, [quote]);
    }));
    expect(note(main, paperId).toJSON()).toBe(note(mirror, paperId).toJSON());
    expect(note(main, paperId).toJSON()).toContain("world");
  });

  it("refuses edits outside notes", () => {
    const { main, mirror, paperId } = setup();
    expect(isNoteOnlyEdit(main.doc, capture(mirror.doc, () => {
      value(addPaper(mirror, "owner", { csl: { type: "article-journal", title: "Slipped in" } }));
    }))).toBe(false);
    expect(isNoteOnlyEdit(main.doc, capture(mirror.doc, () => {
      value(addAnnotation(mirror, "owner", { paperId, kind: "highlight", page: 1, rects: [[0, 0, 1, 1]], color: "#F2B705" }));
    }))).toBe(false);
    expect(isNoteOnlyEdit(main.doc, capture(mirror.doc, () => {
      value(removePaper(mirror, paperId));
    }))).toBe(false);
    expect(isNoteOnlyEdit(main.doc, capture(mirror.doc, () => {
      mirror.doc.getText("test-note").insert(0, "x");
    }))).toBe(false);
    expect(isNoteOnlyEdit(main.doc, capture(mirror.doc, () => {
      mirror.doc.getXmlFragment(`${notePrefix}${paperId}`).insert(0, [paragraph("fine")]);
      mirror.doc.getMap("papers").set("sneaky", "value");
    }))).toBe(false);
  });

  it("refuses edits it cannot place and bytes that are not an update", () => {
    const { main, mirror, paperId } = setup();
    capture(mirror.doc, () => {
      note(mirror, paperId).insert(0, [paragraph("first")]);
    });
    const unplaced = capture(mirror.doc, () => {
      firstText(note(mirror, paperId)).insert(0, "more ");
    });
    expect(isNoteOnlyEdit(main.doc, unplaced)).toBe(false);
    expect(isNoteOnlyEdit(main.doc, new Uint8Array([1, 2, 3, 250, 7]))).toBe(false);
  });
});
