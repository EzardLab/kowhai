import { describe, expect, it } from "vitest";
import { isCollectionOutcome, parseCollectionAction } from "./collections-api";

describe("parseCollectionAction", () => {
  it("keeps each kind of action", () => {
    expect(parseCollectionAction({ kind: "create", name: "熱流" })).toEqual({ kind: "create", name: "熱流" });
    expect(parseCollectionAction({ kind: "create", name: "鉛鉍", parentId: "c1" })).toEqual({ kind: "create", name: "鉛鉍", parentId: "c1" });
    expect(parseCollectionAction({ kind: "rename", id: "c1", name: "熱傳" })).toEqual({ kind: "rename", id: "c1", name: "熱傳" });
    expect(parseCollectionAction({ kind: "remove", id: "c1" })).toEqual({ kind: "remove", id: "c1" });
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p1", "p2"] })).toEqual({ kind: "add", id: "c1", paperIds: ["p1", "p2"] });
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p1"], batch: "drop-1" })).toEqual({ kind: "add", id: "c1", paperIds: ["p1"], batch: "drop-1" });
    expect(parseCollectionAction({ kind: "take-out", id: "c1", paperIds: ["p1"] })).toEqual({ kind: "take-out", id: "c1", paperIds: ["p1"] });
  });

  it("refuses anything else", () => {
    expect(parseCollectionAction(null)).toBeUndefined();
    expect(parseCollectionAction({ kind: "create" })).toBeUndefined();
    expect(parseCollectionAction({ kind: "create", name: "x", parentId: 3 })).toBeUndefined();
    expect(parseCollectionAction({ kind: "rename", id: "c1" })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: [] })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p1"], batch: "" })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p1"], batch: 7 })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p1"], batch: "b".repeat(201) })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p1"], batch: "b".repeat(200) })).toMatchObject({ batch: "b".repeat(200) });
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: [1] })).toBeUndefined();
    expect(parseCollectionAction({ kind: "move", id: "c1" })).toBeUndefined();
  });

  it("refuses ids, names and paper lists far past anything the library makes", () => {
    expect(parseCollectionAction({ kind: "remove", id: "c".repeat(201) })).toBeUndefined();
    expect(parseCollectionAction({ kind: "rename", id: "c1", name: "名".repeat(1001) })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: ["p".repeat(201)] })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: Array.from({ length: 50_001 }, (_, index) => `p${String(index)}`) })).toBeUndefined();
    expect(parseCollectionAction({ kind: "add", id: "c1", paperIds: Array.from({ length: 50_000 }, (_, index) => `p${String(index)}`) })).toBeDefined();
  });
});

describe("isCollectionOutcome", () => {
  it("accepts a success with an id or a failure with a message", () => {
    expect(isCollectionOutcome({ ok: true, id: "c1" })).toBe(true);
    expect(isCollectionOutcome({ ok: false, message: "這一層已經有叫「熱流」的資料夾" })).toBe(true);
    expect(isCollectionOutcome({ ok: true })).toBe(false);
    expect(isCollectionOutcome({ ok: false })).toBe(false);
    expect(isCollectionOutcome("ok")).toBe(false);
  });
});
