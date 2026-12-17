export const narrowReaderQuery = "(max-width: 1199.98px)";

export interface NarrowChoice {
  readonly nav: boolean;
  readonly panel: boolean;
}

export const closedNarrowChoice: NarrowChoice = { nav: false, panel: false };

export interface ReaderFrameInput {
  readonly pdfOpen: boolean;
  readonly narrow: boolean;
  readonly readingMode: boolean;
  readonly panelOpen: boolean;
  readonly narrowChoice: NarrowChoice;
}

export interface ReaderFrame {
  readonly reading: boolean;
  readonly navShown: boolean;
  readonly panelShown: boolean;
  readonly panelFloats: boolean;
}

export function readerFrame(input: ReaderFrameInput): ReaderFrame {
  const reading = input.pdfOpen && (input.narrow ? !input.narrowChoice.nav : input.readingMode);
  return {
    reading,
    navShown: !reading,
    panelShown: input.narrow ? input.narrowChoice.panel : input.panelOpen,
    panelFloats: input.narrow,
  };
}

export function toggledNarrowChoice(choice: NarrowChoice, part: keyof NarrowChoice): NarrowChoice {
  return { ...choice, [part]: !choice[part] };
}
