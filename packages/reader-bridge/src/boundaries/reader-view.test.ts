import { describe, expect, it } from "vitest";
import { settleViewerLocation } from "./reader-view";

function readerWithViewers(...names: readonly string[]) {
  const updated: string[] = [];
  const reader = Object.fromEntries(
    names.map((name) => [name, { _iframeWindow: { PDFViewerApplication: { pdfViewer: { update: () => updated.push(name) } } } }]),
  );
  return { reader, updated };
}

describe("settleViewerLocation", () => {
  it("has pdf.js take the place the view scrolled to as its own at once, in every open view", () => {
    const { reader, updated } = readerWithViewers("_primaryView", "_secondaryView");
    settleViewerLocation(reader);
    expect(updated).toEqual(["_primaryView", "_secondaryView"]);
  });

  it("does nothing for a view that has no PDF viewer yet", () => {
    expect(() => {
      settleViewerLocation({});
      settleViewerLocation({ _primaryView: null });
      settleViewerLocation({ _primaryView: { _iframeWindow: {} } });
      settleViewerLocation({ _primaryView: { _iframeWindow: { PDFViewerApplication: { pdfViewer: {} } } } });
    }).not.toThrow();
  });
});
