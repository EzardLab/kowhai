import { describe, expect, it } from "vitest";
import { reviewKey, type KeyPress } from "./review-keys";

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({ key, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });

describe("reviewKey", () => {
  it("maps the keys named on the screen", () => {
    expect(["ArrowDown", "ArrowUp", "Enter", "e", "R", "x"].map((key) => reviewKey(press(key)))).toEqual(["next", "previous", "confirm", "edit", "reject", null]);
  });

  it("confirms only once while Enter is held, but keeps moving while an arrow is held", () => {
    expect(reviewKey(press("Enter", { repeat: true }))).toBeNull();
    expect(reviewKey(press("ArrowDown", { repeat: true }))).toBe("next");
  });

  it("leaves shortcuts and Chinese input alone", () => {
    expect(reviewKey(press("r", { ctrlKey: true }))).toBeNull();
    expect(reviewKey(press("Enter", { isComposing: true }))).toBeNull();
  });
});
