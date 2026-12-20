import type { Page } from "@playwright/test";

export interface DraggedFile {
  readonly name: string;
  readonly type: string;
  readonly bytes: readonly number[];
}

const dispatch = `({ selector, files, events }) => {
  const target = document.querySelector(selector);
  if (target === null) {
    throw new Error("Nothing matches " + selector);
  }
  const transfer = new DataTransfer();
  for (const file of files) {
    transfer.items.add(new File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
  }
  for (const type of events) {
    target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }
}`;

export async function dragFiles(page: Page, selector: string, files: readonly DraggedFile[], events: readonly string[]): Promise<void> {
  await page.evaluate(`(${dispatch})(${JSON.stringify({ selector, files, events })})`);
}
