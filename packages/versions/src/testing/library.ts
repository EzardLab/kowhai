import { openLibrary, type Library, type Result } from "@kowhai/core";
import * as Y from "yjs";

export function testLibrary(prefix = "a", doc = new Y.Doc()): Library {
  let tick = 0;
  let id = 0;
  return openLibrary(doc, {
    now: () => new Date(Date.UTC(2026, 11, 13, 0, 0, tick++)).toISOString(),
    newId: () => `${prefix}-${String(++id)}`,
  });
}

export function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

export interface Block {
  readonly name: string;
  readonly text?: string;
  readonly marks?: Record<string, unknown>;
  readonly attrs?: Record<string, string | number | boolean>;
  readonly children?: readonly Block[];
}

function build(parent: Y.XmlElement | Y.XmlFragment, blocks: readonly Block[]): void {
  for (const block of blocks) {
    if (block.name === "#text") {
      const text = new Y.XmlText();
      parent.push([text]);
      text.insert(0, block.text ?? "", block.marks ?? {});
      continue;
    }
    const element = new Y.XmlElement(block.name);
    parent.push([element]);
    for (const [key, attr] of Object.entries(block.attrs ?? {})) {
      element.setAttribute(key, String(attr));
    }
    if (block.text !== undefined) {
      const text = new Y.XmlText();
      element.push([text]);
      text.insert(0, block.text, block.marks ?? {});
    }
    build(element, block.children ?? []);
  }
}

export function writeNote(fragment: Y.XmlFragment, blocks: readonly Block[]): void {
  const doc = fragment.doc;
  if (doc === null) {
    build(fragment, blocks);
    return;
  }
  doc.transact(() => {
    build(fragment, blocks);
  });
}
