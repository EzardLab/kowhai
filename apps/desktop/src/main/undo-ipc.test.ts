import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addMember, addPaper, createPaperCollection, listPaperCollections, listPapers, removePaper, type Result } from "@kowhai/core";
import { afterEach, describe, expect, it } from "vitest";
import { collectionChannel } from "../shared/collections-api";
import { actingAs } from "./boundaries/acting-host";
import { serveLibraryCall, type IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";
import { PersonWrite, UndoHistory } from "./undo-history";
import { libraryUndoHistory, personIpc } from "./undo-ipc";

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

const open: LibraryHost[] = [];

async function newHost(): Promise<LibraryHost> {
  const host = await LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-undo-ipc-")), mode: "off", store: undefined });
  open.push(host);
  return host;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((host) => host.close()));
});

function fakeIpc(): IpcHandle & { readonly call: (channel: string, input: unknown) => unknown } {
  const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
  return {
    handle: (channel, listener) => {
      handlers.set(channel, listener);
    },
    call: (channel, input) => handlers.get(channel)?.(undefined, input),
  };
}

const pdf = (text: string): Uint8Array => new TextEncoder().encode(`%PDF-1.4 ${text}`);

describe("window calls through personIpc", () => {
  it("records a labelled call as one undo step, written with the person's origin", async () => {
    const host = await newHost();
    const me = value(addMember(host.library, { name: "Ezard", color: "#F2B705" }));
    const history = libraryUndoHistory(host);
    const ipc = fakeIpc();
    const person = personIpc(ipc, history);
    serveLibraryCall(person, host, {
      channel: collectionChannel,
      parse: () => ({ kind: "create", name: "Reading" }),
      run: (acting) => value(createPaperCollection(acting.library, me.id, "Reading")),
    });
    await ipc.call(collectionChannel, {});
    expect(history.state.undo).toBe("新增資料夾");
    history.undo();
    expect(listPaperCollections(host.library)).toEqual([]);
    await history.close();
  });

  it("leaves a call that is not a step unrecorded and writes it as the host", async () => {
    const host = await newHost();
    const me = value(addMember(host.library, { name: "Ezard", color: "#F2B705" }));
    const history = libraryUndoHistory(host);
    const ipc = fakeIpc();
    serveLibraryCall(personIpc(ipc, history), host, {
      channel: "reader:open-paper",
      parse: () => ({}),
      run: (acting) => {
        expect(acting).toBe(host);
        return value(createPaperCollection(acting.library, me.id, "Not a step"));
      },
    });
    await ipc.call("reader:open-paper", {});
    expect(history.state.undo).toBeNull();
    await history.close();
  });
});

describe("the acting host", () => {
  it("writes with the origin, tells the step about a new PDF only, and keeps the rest of the host", async () => {
    const host = await newHost();
    const saved: [string, number][] = [];
    const origin = new PersonWrite((sha256, savedAs) => saved.push([sha256, savedAs]));
    const acting = actingAs(host, origin);
    expect(acting.library.origin).toBe(origin);
    expect(acting.library.doc).toBe(host.library.doc);
    const sha256 = await acting.savePaperFile(pdf("one"));
    await acting.savePaperFile(pdf("one"));
    expect(saved).toHaveLength(1);
    expect(saved[0]?.[0]).toBe(sha256);
    expect(await acting.readPaperFile(sha256)).toEqual(pdf("one"));
    expect(acting.paperFiles).toBe(host.paperFiles);
  });
});

describe("PDF files of undone steps on disk", () => {
  async function importOne(host: LibraryHost, history: UndoHistory, content: Uint8Array): Promise<string> {
    const me = value(addMember(host.library, { name: "Ezard", color: "#F2B705" }));
    return history.record({ kind: "import" }, async (origin) => {
      const acting = actingAs(host, origin);
      const sha256 = await acting.savePaperFile(content);
      value(addPaper(acting.library, me.id, { csl: { type: "article", title: "One" }, sha256 }));
      return sha256;
    });
  }

  it("removes the file of an import undone at once when the app closes", async () => {
    const host = await newHost();
    const history = libraryUndoHistory(host);
    const sha256 = await importOne(host, history, pdf("undone"));
    history.undo();
    await history.close();
    expect(await host.paperFiles.has(sha256)).toBe(false);
  });

  it("keeps the file after a restore, so restoring the backup gives the paper its file back", async () => {
    const host = await newHost();
    const history = libraryUndoHistory(host);
    const sha256 = await importOne(host, history, pdf("restored"));
    const paper = listPapers(host.library).find((each) => each.sha256 === sha256);
    value(removePaper(host.library, paper?.id ?? ""));
    history.clear();
    await history.close();
    expect(await host.paperFiles.has(sha256)).toBe(true);
  });

  it("keeps the file when the same PDF is saved again before the removal runs", async () => {
    const host = await newHost();
    const history = libraryUndoHistory(host);
    const sha256 = await importOne(host, history, pdf("again"));
    history.undo();
    const closing = history.close();
    const again = host.savePaperFile(pdf("again"));
    await Promise.all([closing, again]);
    expect(await host.paperFiles.has(sha256)).toBe(true);
  });

  it("keeps a file a paper uses when the removal runs", async () => {
    const host = await newHost();
    const history = libraryUndoHistory(host);
    const sha256 = await importOne(host, history, pdf("used"));
    history.undo();
    const me = value(addMember(host.library, { name: "Other", color: "#F2B705" }));
    value(addPaper(host.library, me.id, { csl: { type: "article", title: "Synced" }, sha256 }));
    await history.close();
    expect(await host.paperFiles.has(sha256)).toBe(true);
  });
});
