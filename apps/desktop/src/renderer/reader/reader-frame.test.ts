import { describe, expect, it } from "vitest";
import { closedNarrowChoice, readerFrame, toggledNarrowChoice, type ReaderFrameInput } from "./reader-frame";

const wide: ReaderFrameInput = { pdfOpen: true, narrow: false, readingMode: false, panelOpen: true, narrowChoice: closedNarrowChoice };

describe("readerFrame", () => {
  it("shows the icon rail and the 標註 panel beside the PDF in a wide window", () => {
    expect(readerFrame(wide)).toEqual({ reading: false, navShown: true, panelShown: true, panelFloats: false });
  });

  it("hides the icon rail in reading mode and keeps the panel as it was left", () => {
    expect(readerFrame({ ...wide, readingMode: true })).toEqual({ reading: true, navShown: false, panelShown: true, panelFloats: false });
    expect(readerFrame({ ...wide, readingMode: true, panelOpen: false }).panelShown).toBe(false);
  });

  it("keeps the narrow icon rail in a narrow window and hides only the panel, whatever was saved for wide windows", () => {
    expect(readerFrame({ ...wide, narrow: true })).toEqual({ reading: false, navShown: true, panelShown: false, panelFloats: true });
    expect(readerFrame({ ...wide, narrow: true, readingMode: true })).toEqual({ reading: true, navShown: false, panelShown: false, panelFloats: true });
  });

  it("brings the panel back over the PDF with one click in a narrow window", () => {
    expect(readerFrame({ ...wide, narrow: true, narrowChoice: { panel: true } })).toEqual({ reading: false, navShown: true, panelShown: true, panelFloats: true });
  });

  it("never hides the rail while no PDF is open, so the library stays one click away", () => {
    expect(readerFrame({ ...wide, pdfOpen: false, readingMode: true }).navShown).toBe(true);
    expect(readerFrame({ ...wide, pdfOpen: false, narrow: true }).navShown).toBe(true);
  });
});

describe("toggledNarrowChoice", () => {
  it("flips the panel choice", () => {
    expect(toggledNarrowChoice(closedNarrowChoice, "panel")).toEqual({ panel: true });
    expect(toggledNarrowChoice({ panel: true }, "panel")).toEqual({ panel: false });
  });
});
