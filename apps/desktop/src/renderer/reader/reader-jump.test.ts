import { describe, expect, it, vi } from "vitest";
import { createJumpStore, jumpFits, type ReaderJump } from "./reader-jump";

const jump = (annotationId: string, paperId = "paper-a"): ReaderJump => ({ paperId, paperTitle: "A paper", annotationId, page: 2 });

describe("createJumpStore", () => {
  it("keeps the newest request until it is settled, and tells listeners", () => {
    const store = createJumpStore();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.request(jump("one"));
    store.request(jump("two"));
    expect(store.pending()?.annotationId).toBe("two");
    expect(listener).toHaveBeenCalledTimes(2);
    const current = store.pending();
    if (current === null) {
      throw new Error("expected a pending jump");
    }
    store.settle(current);
    expect(store.pending()).toBeNull();
    stop();
    store.request(jump("three"));
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("does not drop a newer request when an older one settles", () => {
    const store = createJumpStore();
    store.request(jump("one"));
    const older = store.pending();
    store.request(jump("two"));
    if (older === null) {
      throw new Error("expected a pending jump");
    }
    store.settle(older);
    expect(store.pending()?.annotationId).toBe("two");
    store.drop();
    expect(store.pending()).toBeNull();
  });

  it("gives each request its own object, so asking twice for the same quote jumps twice", () => {
    const store = createJumpStore();
    const same = jump("one");
    store.request(same);
    const first = store.pending();
    store.request(same);
    expect(store.pending()).not.toBe(first);
  });
});

describe("jumpFits", () => {
  it("fits only the paper the jump is for", () => {
    expect(jumpFits(jump("one"), "paper-a")).toBe(true);
    expect(jumpFits(jump("one"), "paper-b")).toBe(false);
    expect(jumpFits(jump("one"), undefined)).toBe(false);
    expect(jumpFits(null, "paper-a")).toBe(false);
  });
});
