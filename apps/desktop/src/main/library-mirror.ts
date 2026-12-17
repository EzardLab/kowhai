import * as Y from "yjs";
import { isNoteOnlyEdit } from "./note-edits";

export const rendererOrigin = Symbol("renderer note edit");

export class LibraryMirror {
  readonly #doc: Y.Doc;
  readonly #listeners = new Set<(update: Uint8Array) => void>();

  constructor(doc: Y.Doc) {
    this.#doc = doc;
    doc.on("update", this.#onUpdate);
  }

  state(): Uint8Array {
    return Y.encodeStateAsUpdate(this.#doc);
  }

  applyNoteEdit(update: unknown): boolean {
    if (!(update instanceof Uint8Array) || !isNoteOnlyEdit(this.#doc, update)) {
      return false;
    }
    Y.applyUpdate(this.#doc, update, rendererOrigin);
    return true;
  }

  onUpdate(listener: (update: Uint8Array) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  dispose(): void {
    this.#doc.off("update", this.#onUpdate);
    this.#listeners.clear();
  }

  readonly #onUpdate = (update: Uint8Array): void => {
    for (const listener of this.#listeners) {
      listener(update);
    }
  };
}
