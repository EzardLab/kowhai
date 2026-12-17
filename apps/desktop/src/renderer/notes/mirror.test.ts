import { addPaper, ensureMember, listPapers, openLibrary, paperNote, type Result } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { LibraryDocBridge } from "../../shared/bridge";
import { RendererMirror } from "./mirror";

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

function fakeMain(accept: (update: Uint8Array) => boolean) {
  const doc = new Y.Doc();
  let id = 0;
  const library = openLibrary(doc, { now: () => "2026-12-13T00:00:00.000Z", newId: () => `main-${String(++id)}` });
  const listeners = new Set<(update: Uint8Array) => void>();
  doc.on("update", (update: Uint8Array) => {
    for (const listener of listeners) {
      listener(update);
    }
  });
  const received: Uint8Array[] = [];
  const bridge: LibraryDocBridge = {
    state: () => Promise.resolve(Y.encodeStateAsUpdate(doc)),
    applyNoteEdit: (update) => {
      received.push(update);
      const accepted = accept(update);
      if (accepted) {
        Y.applyUpdate(doc, update);
      }
      return Promise.resolve(accepted);
    },
    onUpdate: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { doc, library, bridge, received };
}

const flush = () => new Promise((done) => setTimeout(done, 0));

describe("RendererMirror", () => {
  it("loads main's library, follows later changes and sends its own edits back", async () => {
    const main = fakeMain(() => true);
    const owner = value(ensureMember(main.library, { id: "owner", name: "Owner", color: "#F2B705" }));
    const paper = value(addPaper(main.library, owner.id, { csl: { type: "article-journal", title: "First" } }));
    const mirror = new RendererMirror(main.bridge, () => {
      throw new Error("refused");
    });
    let changes = 0;
    mirror.onChange(() => {
      changes += 1;
    });
    await mirror.start();
    expect(listPapers(mirror.library).map((each) => each.csl.title)).toEqual(["First"]);
    expect(main.received).toHaveLength(0);

    value(addPaper(main.library, owner.id, { csl: { type: "article-journal", title: "Second" } }));
    expect(listPapers(mirror.library)).toHaveLength(2);
    expect(main.received).toHaveLength(0);

    paperNote(mirror.library, paper.id)?.insert(0, [new Y.XmlText("typed in the renderer")]);
    await flush();
    expect(main.received).toHaveLength(1);
    expect(paperNote(main.library, paper.id)?.toJSON()).toBe("typed in the renderer");
    expect(changes).toBeGreaterThanOrEqual(3);
    mirror.dispose();
  });

  it("reports a refused edit", async () => {
    const main = fakeMain(() => false);
    const owner = value(ensureMember(main.library, { id: "owner", name: "Owner", color: "#F2B705" }));
    const paper = value(addPaper(main.library, owner.id, { csl: { type: "article-journal", title: "First" } }));
    let refused = 0;
    const mirror = new RendererMirror(main.bridge, () => {
      refused += 1;
    });
    await mirror.start();
    paperNote(mirror.library, paper.id)?.insert(0, [new Y.XmlText("lost")]);
    await flush();
    expect(refused).toBe(1);
    mirror.dispose();
  });
});
