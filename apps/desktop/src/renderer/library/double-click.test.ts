import { describe, expect, it } from "vitest";
import { firstPressedPaper, repeatClick } from "./double-click";

const press = (detail: number, button = 0) => ({ button, detail });

describe("firstPressedPaper", () => {
  it("remembers the paper under the first press of a click", () => {
    expect(firstPressedPaper(null, press(1), "p1")).toBe("p1");
    expect(firstPressedPaper("p1", press(1), "p2")).toBe("p2");
    expect(firstPressedPaper("p1", press(1), null)).toBeNull();
  });

  it("keeps it for the second press, wherever that lands after the line moved", () => {
    expect(firstPressedPaper("p1", press(2), null)).toBe("p1");
    expect(firstPressedPaper("p1", press(2), "p2")).toBe("p1");
    expect(firstPressedPaper("p1", press(3), "p2")).toBe("p1");
  });

  it("forgets it on any other button", () => {
    expect(firstPressedPaper("p1", press(1, 2), "p1")).toBeNull();
    expect(firstPressedPaper("p1", press(2, 1), "p1")).toBeNull();
  });
});

describe("repeatClick", () => {
  it("opens the first pressed paper on the second click", () => {
    expect(repeatClick("p1", press(2))).toEqual({ kind: "open", paperId: "p1" });
  });

  it("keeps later clicks of the same burst from doing anything else", () => {
    expect(repeatClick("p1", press(3))).toEqual({ kind: "swallow" });
  });

  it("leaves single clicks, keyboard clicks and bursts that did not start on a paper alone", () => {
    expect(repeatClick("p1", press(1))).toEqual({ kind: "own" });
    expect(repeatClick("p1", press(0))).toEqual({ kind: "own" });
    expect(repeatClick(null, press(2))).toEqual({ kind: "own" });
    expect(repeatClick("p1", press(2, 1))).toEqual({ kind: "own" });
  });
});
