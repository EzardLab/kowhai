import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, listPapers } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import type { LibraryChange } from "../shared/bridge";
import { broadcastLibraryChanges, serveLibraryCall, type IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";

class FakeIpc implements IpcHandle {
  readonly #handlers = new Map<string, (event: unknown, input: unknown) => unknown>();

  readonly handle = (channel: string, listener: (event: unknown, input: unknown) => unknown): void => {
    this.#handlers.set(channel, listener);
  };

  invoke(channel: string, input: unknown): Promise<unknown> {
    const handler = this.#handlers.get(channel);
    if (handler === undefined) {
      return Promise.reject(new Error(`No handler for ${channel}`));
    }
    try {
      return Promise.resolve(handler({}, input));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-calls-")), mode: "off", store: undefined });
}

describe("library calls in main", () => {
  it("serves a call that writes through core and refuses unexpected input", async () => {
    const library = await host();
    const ipc = new FakeIpc();
    serveLibraryCall(ipc, library, {
      channel: "test:add-paper",
      parse: (input) => (typeof input === "string" && input !== "" ? input : undefined),
      run: (each, title) => {
        const added = addPaper(each.library, each.owner().id, { csl: { type: "article-journal", title } });
        return added.ok ? added.value.id : undefined;
      },
    });
    const id = await ipc.invoke("test:add-paper", "Digital twins");
    expect(listPapers(library.library).map((paper) => paper.id)).toEqual([id]);
    await expect(ipc.invoke("test:add-paper", 42)).rejects.toThrow("Unexpected input for test:add-paper");
    expect(listPapers(library.library)).toHaveLength(1);
    await library.close();
  });

  it("sends one change per write, naming the parts of the library that changed", async () => {
    const library = await host();
    const sent: LibraryChange[] = [];
    const stop = broadcastLibraryChanges(library, (channel, change) => {
      expect(channel).toBe("library:changed");
      sent.push(change);
    });
    const owner = library.owner();
    addPaper(library.library, owner.id, { csl: { type: "article-journal", title: "A" } });
    library.setNote("hello");
    stop();
    addPaper(library.library, owner.id, { csl: { type: "article-journal", title: "B" } });
    expect(sent).toEqual([
      { origin: "local", parts: ["members"] },
      { origin: "local", parts: ["papers"] },
      { origin: "local", parts: ["test-note"] },
    ]);
    await library.close();
  });
});
