import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addMember, addPaper, getPaper, getReadingStatus, removePaper, restoreLibrary, setPaperFile, setReadingStatus, startReading } from "./index";
import { openLibrary, type Library } from "./store";
import type { Result } from "./types";

function testLibrary(prefix = "a"): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(new Y.Doc(), {
    now: () => new Date(Date.UTC(2026, 11, 19, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function seeded(): { library: Library; by: string; other: string; paper: string } {
  const library = testLibrary();
  const by = value(addMember(library, { name: "Ezard", color: "#F2B705" })).id;
  const other = value(addMember(library, { name: "Other", color: "#0057B7" })).id;
  const paper = value(addPaper(library, by, { csl: { type: "article", title: "First" } })).id;
  return { library, by, other, paper };
}

function copyTo(from: Library, to: Library): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc));
}

describe("reading status", () => {
  it("is unread until someone sets it, and can go back to unread", () => {
    const { library, by, paper } = seeded();
    const stored = getPaper(library, paper);
    expect(getReadingStatus(library, by, paper)).toBe("unread");
    for (const status of ["reading", "read", "unread"] as const) {
      expect(value(setReadingStatus(library, by, paper, status))).toBe(status);
      expect(getReadingStatus(library, by, paper)).toBe(status);
    }
    expect(getPaper(library, paper)).toEqual(stored);
  });

  it("is each member's own", () => {
    const { library, by, other, paper } = seeded();
    value(setReadingStatus(library, by, paper, "read"));
    expect(getReadingStatus(library, other, paper)).toBe("unread");
    value(setReadingStatus(library, other, paper, "reading"));
    expect(getReadingStatus(library, by, paper)).toBe("read");
  });

  it("opening a paper moves it from unread to reading and leaves a read paper read", () => {
    const { library, by, paper } = seeded();
    expect(value(startReading(library, by, paper))).toBe("reading");
    value(setReadingStatus(library, by, paper, "read"));
    const before = Y.encodeStateVector(library.doc);
    expect(value(startReading(library, by, paper))).toBe("read");
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("refuses an unknown member or paper, and writes nothing for the same status", () => {
    const { library, by, paper } = seeded();
    value(setReadingStatus(library, by, paper, "read"));
    const before = Y.encodeStateVector(library.doc);
    expect(setReadingStatus(library, "nobody", paper, "read")).toMatchObject({ ok: false, error: "member-not-found" });
    expect(setReadingStatus(library, by, "missing", "read")).toMatchObject({ ok: false, error: "paper-not-found" });
    expect(startReading(library, "nobody", paper)).toMatchObject({ ok: false, error: "member-not-found" });
    expect(startReading(library, by, "missing")).toMatchObject({ ok: false, error: "paper-not-found" });
    value(setReadingStatus(library, by, paper, "read"));
    expect(Y.encodeStateVector(library.doc)).toEqual(before);
  });

  it("reads a status it does not know as unread", () => {
    const { library, by, paper } = seeded();
    const stored = library.doc.getMap("papers").get(paper);
    if (!(stored instanceof Y.Map)) {
      throw new Error("The paper is not stored as a map");
    }
    stored.set(`reading:${by}`, "skimmed");
    expect(getReadingStatus(library, by, paper)).toBe("unread");
  });

  it("keeps both members' statuses and other paper changes made on two devices", () => {
    const { library, by, other, paper } = seeded();
    const device = testLibrary("b");
    copyTo(library, device);
    value(setReadingStatus(library, by, paper, "read"));
    value(setReadingStatus(device, other, paper, "reading"));
    value(setPaperFile(device, paper, { pageCount: 12 }));
    copyTo(library, device);
    copyTo(device, library);
    for (const each of [library, device]) {
      expect(getReadingStatus(each, by, paper)).toBe("read");
      expect(getReadingStatus(each, other, paper)).toBe("reading");
      expect(getPaper(each, paper)?.pageCount).toBe(12);
    }
  });

  it("goes with a removed paper and comes back with a restored version", () => {
    const { library, by, paper } = seeded();
    value(setReadingStatus(library, by, paper, "read"));
    const version = testLibrary("v");
    copyTo(library, version);
    value(setReadingStatus(library, by, paper, "unread"));
    value(restoreLibrary(library, version));
    expect(getReadingStatus(library, by, paper)).toBe("read");
    value(removePaper(library, paper));
    expect(getReadingStatus(library, by, paper)).toBe("unread");
    value(restoreLibrary(library, version));
    expect(getReadingStatus(library, by, paper)).toBe("read");
  });
});
