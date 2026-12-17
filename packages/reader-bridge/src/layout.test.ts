import { describe, expect, it } from "vitest";
import { defaultReaderLayout, parseReaderLayout, sidebarCallbacks, type SidebarLayout } from "./layout";

describe("parseReaderLayout", () => {
  it("starts as zotero/reader does, with its annotation sidebar open, and with the annotation panel open", () => {
    expect(parseReaderLayout(null)).toEqual({ sidebarOpen: true, sidebarWidth: 240, sidebarView: "annotations", panelOpen: true });
  });

  it("reads a saved layout and keeps the width inside the range the reader allows", () => {
    expect(parseReaderLayout(JSON.stringify({ sidebarOpen: true, sidebarWidth: 300, sidebarView: "outline", panelOpen: false }))).toEqual({
      sidebarOpen: true,
      sidebarWidth: 300,
      sidebarView: "outline",
      panelOpen: false,
    });
    expect(parseReaderLayout(JSON.stringify({ sidebarWidth: 2000 })).sidebarWidth).toBe(480);
    expect(parseReaderLayout(JSON.stringify({ sidebarWidth: 10 })).sidebarWidth).toBe(160);
  });

  it("falls back to the default for each part it cannot read", () => {
    expect(parseReaderLayout("{not json")).toEqual(defaultReaderLayout);
    expect(parseReaderLayout(JSON.stringify([1, 2]))).toEqual(defaultReaderLayout);
    expect(parseReaderLayout(JSON.stringify({ sidebarOpen: "no", sidebarView: "chat", panelOpen: false }))).toEqual({ ...defaultReaderLayout, panelOpen: false });
  });
});

describe("sidebarCallbacks", () => {
  it("reports what the reader's sidebar controls change", () => {
    const changes: Partial<SidebarLayout>[] = [];
    const callbacks = sidebarCallbacks((change) => changes.push(change));
    callbacks.onToggleSidebar(true);
    callbacks.onChangeSidebarWidth(312.6);
    callbacks.onChangeSidebarWidth(900);
    callbacks.onChangeSidebarView("outline");
    expect(changes).toEqual([{ sidebarOpen: true }, { sidebarWidth: 313 }, { sidebarWidth: 480 }, { sidebarView: "outline" }]);
  });

  it("ignores values it does not understand", () => {
    const changes: Partial<SidebarLayout>[] = [];
    const callbacks = sidebarCallbacks((change) => changes.push(change));
    callbacks.onToggleSidebar("open");
    callbacks.onChangeSidebarWidth(Number.NaN);
    callbacks.onChangeSidebarView("chat");
    expect(changes).toEqual([]);
  });
});
