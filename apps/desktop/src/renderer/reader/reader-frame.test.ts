import { describe, expect, it } from "vitest";
import { closedNarrowChoice, readerFrame, toggledNarrowChoice, type ReaderFrameInput } from "./reader-frame";

const wide: ReaderFrameInput = { pdfOpen: true, narrow: false, readingMode: false, panelOpen: true, narrowChoice: closedNarrowChoice };

describe("readerFrame", () => {
  it("shows the app nav and the 標註 panel beside the PDF in a wide window", () => {
    expect(readerFrame(wide)).toEqual({ reading: false, navShown: true, panelShown: true, panelFloats: false });
  });

  it("hides the app nav in reading mode and keeps the panel as it was left", () => {
    expect(readerFrame({ ...wide, readingMode: true })).toEqual({ reading: true, navShown: false, panelShown: true, panelFloats: false });
    expect(readerFrame({ ...wide, readingMode: true, panelOpen: false }).panelShown).toBe(false);
  });

  it("hides the nav and the panel in a narrow window, whatever was saved for wide windows", () => {
    expect(readerFrame({ ...wide, narrow: true })).toEqual({ reading: true, navShown: false, panelShown: false, panelFloats: true });
  });

  it("brings the nav or the panel back with one click in a narrow window, the panel over the PDF", () => {
    expect(readerFrame({ ...wide, narrow: true, narrowChoice: { nav: true, panel: false } })).toEqual({ reading: false, navShown: true, panelShown: false, panelFloats: true });
    expect(readerFrame({ ...wide, narrow: true, narrowChoice: { nav: false, panel: true } })).toEqual({ reading: true, navShown: false, panelShown: true, panelFloats: true });
  });

  it("never hides the nav while no PDF is open, so the library stays one click away", () => {
    expect(readerFrame({ ...wide, pdfOpen: false, readingMode: true }).navShown).toBe(true);
    expect(readerFrame({ ...wide, pdfOpen: false, narrow: true }).navShown).toBe(true);
  });
});

describe("toggledNarrowChoice", () => {
  it("flips one part and leaves the other", () => {
    expect(toggledNarrowChoice(closedNarrowChoice, "nav")).toEqual({ nav: true, panel: false });
    expect(toggledNarrowChoice({ nav: true, panel: true }, "panel")).toEqual({ nav: true, panel: false });
  });
});
