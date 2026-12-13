import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { replaceText } from "./text-edit";

describe("replaceText", () => {
  it("leaves the text equal to the new value", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (before, after) => {
        const doc = new Y.Doc();
        const text = doc.getText("note");
        text.insert(0, before);
        replaceText(text, after);
        expect(text.toJSON()).toBe(after);
      }),
    );
  });

  it("touches only the changed part, so two devices' edits at both ends both survive", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.getText("note").insert(0, "hello");
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    replaceText(a.getText("note"), "A: hello");
    replaceText(b.getText("note"), "hello :B");
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(a.getText("note").toJSON()).toBe("A: hello :B");
    expect(b.getText("note").toJSON()).toBe("A: hello :B");
  });

  it("makes no update when nothing changed", () => {
    const doc = new Y.Doc();
    const text = doc.getText("note");
    text.insert(0, "same");
    let updates = 0;
    doc.on("update", () => {
      updates += 1;
    });
    replaceText(text, "same");
    expect(updates).toBe(0);
  });

  it("makes one update for a change in the middle", () => {
    const doc = new Y.Doc();
    const text = doc.getText("note");
    text.insert(0, "abcdef");
    let updates = 0;
    doc.on("update", () => {
      updates += 1;
    });
    replaceText(text, "abXYef");
    expect(updates).toBe(1);
    expect(text.toJSON()).toBe("abXYef");
  });
});
