import { describe, expect, it } from "vitest";
import { defaultReaderLayout, parseReaderLayout, sidebarCallbacks, type SidebarLayout } from "./layout";

describe("parseReaderLayout", () => {
  it("starts with zotero/reader's sidebar closed on thumbnails, the annotation panel open and reading mode off", () => {
    expect(parseReaderLayout(null)).toEqual({ sidebarOpen: false, sidebarWidth: 240, sidebarView: "thumbnails", panelOpen: true, readingMode: false });
  });

  it("closes a saved sidebar that showed zotero/reader's annotation list, since the 標註 panel lists them", () => {
    expect(parseReaderLayout(JSON.stringify({ sidebarOpen: true, sidebarView: "annotations" }))).toEqual({ ...defaultReaderLayout, sidebarOpen: false, sidebarView: "thumbnails" });
    expect(parseReaderLayout(JSON.stringify({ sidebarOpen: true, sidebarWidth: 300 }))).toEqual({ ...defaultReaderLayout, sidebarOpen: false, sidebarWidth: 300 });
  });

  it("reads a saved layout and keeps the width inside the range the reader allows", () => {
    expect(parseReaderLayout(JSON.stringify({ sidebarOpen: true, sidebarWidth: 300, sidebarView: "outline", panelOpen: false, readingMode: true }))).toEqual({
      sidebarOpen: true,
      sidebarWidth: 300,
      sidebarView: "outline",
      panelOpen: false,
      readingMode: true,
    });
    expect(parseReaderLayout(JSON.stringify({ sidebarWidth: 2000 })).sidebarWidth).toBe(480);
    expect(parseReaderLayout(JSON.stringify({ sidebarWidth: 10 })).sidebarWidth).toBe(160);
  });

  it("falls back to the default for each part it cannot read", () => {
    expect(parseReaderLayout("{not json")).toEqual(defaultReaderLayout);
    expect(parseReaderLayout(JSON.stringify([1, 2]))).toEqual(defaultReaderLayout);
    expect(parseReaderLayout(JSON.stringify({ sidebarOpen: "no", sidebarView: "chat", panelOpen: false, readingMode: "yes" }))).toEqual({ ...defaultReaderLayout, panelOpen: false });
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
    callbacks.onChangeSidebarView("annotations");
    expect(changes).toEqual([]);
  });
});
