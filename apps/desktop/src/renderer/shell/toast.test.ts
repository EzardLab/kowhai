import { describe, expect, it } from "vitest";
import { createToastStore, escapeClosesToast, toastShownMs } from "./toast";

describe("toasts", () => {
  it("shows one toast at a time, the newest replacing the one before", () => {
    const store = createToastStore();
    let told = 0;
    store.subscribe(() => {
      told += 1;
    });
    const first = store.show({ message: "已刪除註記" });
    const second = store.show({ message: "已復原：刪除註記", shownMs: 3_000 });
    expect(store.current()).toEqual({ id: second, message: "已復原：刪除註記", shownMs: 3_000 });
    store.dismiss(first);
    expect(store.current()?.id).toBe(second);
    store.dismiss(second);
    expect(store.current()).toBeNull();
    expect(told).toBe(3);
  });

  it("stays about eight seconds unless told otherwise", () => {
    const store = createToastStore();
    store.show({ message: "已確認論點" });
    expect(store.current()?.shownMs).toBe(toastShownMs);
    expect(toastShownMs).toBe(8_000);
  });

  it("stops telling a listener that left", () => {
    const store = createToastStore();
    let told = 0;
    const stop = store.subscribe(() => {
      told += 1;
    });
    stop();
    store.show({ message: "x" });
    expect(told).toBe(0);
  });

  it("closes on Esc from anywhere, unless something else open took the Esc first", () => {
    expect(escapeClosesToast({ key: "Escape", defaultPrevented: false, isComposing: false })).toBe(true);
    expect(escapeClosesToast({ key: "Escape", defaultPrevented: true, isComposing: false })).toBe(false);
    expect(escapeClosesToast({ key: "Escape", defaultPrevented: false, isComposing: true })).toBe(false);
    expect(escapeClosesToast({ key: "Enter", defaultPrevented: false, isComposing: false })).toBe(false);
  });
});
