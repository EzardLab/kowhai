import { describe, expect, it } from "vitest";
import { placeTip } from "./tip-placement";

const viewport = { width: 1000, height: 800 };
const tip = { width: 80, height: 28 };

describe("placeTip", () => {
  it("centres the tip under the button", () => {
    expect(placeTip({ left: 100, top: 10, width: 28, height: 28 }, tip, viewport)).toEqual({ left: 74, top: 44, side: "below" });
  });

  it("keeps the tip inside the window at either edge", () => {
    expect(placeTip({ left: 0, top: 10, width: 28, height: 28 }, tip, viewport).left).toBe(4);
    expect(placeTip({ left: 990, top: 10, width: 28, height: 28 }, tip, viewport).left).toBe(916);
  });

  it("goes above the button when there is no room below", () => {
    expect(placeTip({ left: 100, top: 770, width: 28, height: 28 }, tip, viewport)).toEqual({ left: 74, top: 736, side: "above" });
  });

  it("stays below when there is no room above either", () => {
    expect(placeTip({ left: 100, top: 10, width: 28, height: 28 }, tip, { width: 1000, height: 60 }).side).toBe("below");
  });
});
