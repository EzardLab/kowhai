import { describe, expect, it } from "vitest";
import { draggedWidth, panelRoom, parsePanelWidth } from "./panel-widths";

describe("draggedWidth", () => {
  it("widens a left panel to the right and a right panel to the left", () => {
    expect(draggedWidth({ side: "left", start: 232, by: 50, smallest: 160, largest: 800 })).toBe(282);
    expect(draggedWidth({ side: "right", start: 288, by: -50, smallest: 220, largest: 800 })).toBe(338);
  });

  it("stops at the smallest and largest width", () => {
    expect(draggedWidth({ side: "left", start: 232, by: -500, smallest: 160, largest: 800 })).toBe(160);
    expect(draggedWidth({ side: "right", start: 288, by: -5000, smallest: 220, largest: 800 })).toBe(800);
  });

  it("does not jump when the panel already is outside its limits", () => {
    expect(draggedWidth({ side: "left", start: 300, by: 5, smallest: 160, largest: 200 })).toBe(300);
    expect(draggedWidth({ side: "left", start: 120, by: -5, smallest: 160, largest: 800 })).toBe(120);
  });
});

describe("panelRoom", () => {
  it("leaves the content beside the panel 320 px", () => {
    expect(panelRoom("left", { left: 48, right: 280 }, { left: 280, right: 1440 })).toBe(1072);
    expect(panelRoom("right", { left: 1152, right: 1440 }, { left: 48, right: 1152 })).toBe(1072);
  });

  it("counts the content under a panel that floats over it", () => {
    expect(panelRoom("right", { left: 812, right: 1100 }, { left: 48, right: 1100 })).toBe(732);
  });
});

describe("parsePanelWidth", () => {
  it("reads a saved width and ignores anything else", () => {
    expect(parsePanelWidth("folders", "300")).toBe(300);
    expect(parsePanelWidth("folders", null)).toBeUndefined();
    expect(parsePanelWidth("folders", "")).toBeUndefined();
    expect(parsePanelWidth("folders", "wide")).toBeUndefined();
    expect(parsePanelWidth("folders", "12")).toBeUndefined();
    expect(parsePanelWidth("folders", "99999")).toBeUndefined();
  });
});
