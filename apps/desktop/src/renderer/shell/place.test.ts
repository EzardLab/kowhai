import { describe, expect, it } from "vitest";
import { firstPlace, formatPlace, parsePlace, placeKey, placeMemoryIn, startingPoint, type Place } from "./place";

function storageWith(saved: string | null) {
  const values = new Map<string, string>(saved === null ? [] : [[placeKey, saved]]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("the saved place", () => {
  it("starts in the library when nothing was saved", () => {
    expect(parsePlace(null)).toEqual(firstPlace);
    expect(parsePlace("")).toEqual(firstPlace);
  });

  it("round-trips every folder kind, also with odd characters in an id", () => {
    const places: readonly Place[] = [
      firstPlace,
      { screen: "reader", folder: { kind: "unfiled" }, columnHidden: true, paperId: "paper-1" },
      { screen: "notes", folder: { kind: "collection", id: "a&b=c 資料夾" }, columnHidden: false, paperId: null },
    ];
    for (const place of places) {
      expect(parsePlace(formatPlace(place))).toEqual(place);
    }
  });

  it("falls back for values it does not know", () => {
    expect(parsePlace("screen=&folder=shelf&column=maybe&paper=")).toEqual(firstPlace);
    expect(parsePlace("folder=collection")).toEqual(firstPlace);
  });
});

describe("placeMemoryIn", () => {
  it("keeps the other parts when one changes, also for the next start", () => {
    const storage = storageWith(null);
    const memory = placeMemoryIn(storage);
    memory.update({ screen: "reader", paperId: "paper-1" });
    memory.update({ columnHidden: true });
    const expected = { screen: "reader", folder: { kind: "all" }, columnHidden: true, paperId: "paper-1" };
    expect(memory.current()).toEqual(expected);
    expect(placeMemoryIn(storage).current()).toEqual(expected);
  });

  it("still remembers for this session when the storage is full", () => {
    const memory = placeMemoryIn({
      getItem: () => null,
      setItem: () => {
        throw new Error("full");
      },
    });
    memory.update({ screen: "sync" });
    expect(memory.current().screen).toBe("sync");
  });
});

describe("startingPoint", () => {
  const reading: Place = { ...firstPlace, screen: "reader", paperId: "paper-1" };

  it("goes back to the last screen and its paper", () => {
    expect(startingPoint("", reading)).toEqual({ hash: "#/reader", paperId: "paper-1" });
  });

  it("leaves the paper for later when another screen was open", () => {
    expect(startingPoint("", { ...reading, screen: "notes" })).toEqual({ hash: "#/notes", paperId: null });
  });

  it("keeps the screen of an address that is already there", () => {
    expect(startingPoint("#/sync", reading)).toEqual({ hash: "#/sync", paperId: null });
    expect(startingPoint("#/reader", { ...reading, screen: "library" })).toEqual({ hash: "#/reader", paperId: "paper-1" });
  });
});
