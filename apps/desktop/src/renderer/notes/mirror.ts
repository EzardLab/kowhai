import { openLibrary, type Library } from "@kowhai/core";
import * as Y from "yjs";
import type { LibraryDocBridge } from "../../shared/bridge";

const fromMain = Symbol("from main");

export class RendererMirror {
  readonly doc = new Y.Doc();
  readonly library: Library;
  readonly #bridge: LibraryDocBridge;
  readonly #onRefused: () => void;
  readonly #listeners = new Set<() => void>();
  #unsubscribe: (() => void) | undefined;
  #disposed = false;

  constructor(bridge: LibraryDocBridge, onRefused: () => void) {
    this.#bridge = bridge;
    this.#onRefused = onRefused;
    this.library = openLibrary(this.doc, { now: () => new Date().toISOString(), newId: () => crypto.randomUUID() });
    this.doc.on("update", this.#onUpdate);
  }

  async start(): Promise<void> {
    this.#unsubscribe = this.#bridge.onUpdate((update) => {
      if (!this.#disposed) {
        Y.applyUpdate(this.doc, update, fromMain);
      }
    });
    const state = await this.#bridge.state();
    if (!this.#disposed) {
      Y.applyUpdate(this.doc, state, fromMain);
    }
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  dispose(): void {
    this.#disposed = true;
    this.#unsubscribe?.();
    this.doc.off("update", this.#onUpdate);
    this.#listeners.clear();
    this.doc.destroy();
  }

  readonly #onUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin !== fromMain && !this.#disposed) {
      this.#bridge.applyNoteEdit(update).then(
        (accepted) => {
          if (!accepted) {
            this.#onRefused();
          }
        },
        () => {
          this.#onRefused();
        },
      );
    }
    for (const listener of this.#listeners) {
      listener();
    }
  };
}
