import type { Page } from "@playwright/test";

export interface ZoteroMark {
  readonly text: string;
  readonly comment: string;
  readonly selected: boolean;
}

const readMarks = `(() => {
  const state = globalThis._reader?._state;
  if (!state) return [];
  return state.annotations
    .filter((mark) => !mark._hidden)
    .map((mark) => ({ text: mark.text ?? "", comment: mark.comment ?? "", selected: state.selectedAnnotationIDs.includes(mark.id) }));
})()`;

export async function zoteroMarks(window: Page): Promise<readonly ZoteroMark[]> {
  const frame = window.frames().find((each) => each.url().includes("reader.html") && !each.isDetached());
  return frame === undefined ? [] : frame.evaluate<readonly ZoteroMark[]>(readMarks);
}

export async function selectedZoteroText(window: Page): Promise<string> {
  return (await zoteroMarks(window))
    .filter((mark) => mark.selected)
    .map((mark) => mark.text)
    .join("\n");
}
