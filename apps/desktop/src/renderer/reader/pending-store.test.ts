import { describe, expect, it } from "vitest";
import { createPendingStore } from "./pending-store";

describe("createPendingStore", () => {
  it("keeps a copy of the newest request until that request settles", () => {
    const store = createPendingStore<{ readonly paperId: string }>();
    const asked = { paperId: "a" };
    store.request(asked);
    const first = store.pending();
    expect(first).toEqual(asked);
    expect(first).not.toBe(asked);
    store.request({ paperId: "b" });
    if (first !== null) {
      store.settle(first);
    }
    expect(store.pending()?.paperId).toBe("b");
    store.drop();
    expect(store.pending()).toBeNull();
  });
});
