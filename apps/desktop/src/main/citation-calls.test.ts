import { addAnnotation, addPaper, ensureMember, openLibrary, type Library, type Member } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { citationChannels } from "../shared/citations";
import { serveCitations, type CitationDeps } from "./citation-calls";
import type { IpcHandle } from "./library-calls";

class FakeIpc implements IpcHandle {
  readonly #handlers = new Map<string, (event: unknown, input: unknown) => unknown>();

  readonly handle = (channel: string, listener: (event: unknown, input: unknown) => unknown): void => {
    this.#handlers.set(channel, listener);
  };

  async invoke(channel: string, input: unknown): Promise<unknown> {
    const handler = this.#handlers.get(channel);
    if (handler === undefined) {
      throw new Error(`No handler for ${channel}`);
    }
    return await handler({}, input);
  }
}

interface Served {
  readonly ipc: FakeIpc;
  readonly paperId: string;
  readonly annotationId: string;
  readonly clipboard: string[];
  readonly written: Map<string, string>;
  readonly asked: string[];
}

function serve(overrides: Partial<CitationDeps> = {}): Served {
  let id = 0;
  const library: Library = openLibrary(new Y.Doc(), { newId: () => `id-${String((id += 1))}`, now: () => "2026-12-20T00:00:00.000Z" });
  const member = ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  const owner: Member = member.value;
  const paper = addPaper(library, owner.id, {
    csl: { type: "article-journal", title: "Digital twins", author: [{ given: "Ada", family: "Lovelace" }], issued: { "date-parts": [[2021]] } },
  });
  if (!paper.ok) {
    throw new Error(paper.message);
  }
  const annotation = addAnnotation(library, owner.id, {
    paperId: paper.value.id,
    kind: "highlight",
    page: 2,
    rects: [[0, 0, 10, 10]],
    quote: { exact: "Twins mirror plants.", prefix: "", suffix: "" },
    color: "#ffd400",
  });
  if (!annotation.ok) {
    throw new Error(annotation.message);
  }
  const clipboard: string[] = [];
  const written = new Map<string, string>();
  const asked: string[] = [];
  const ipc = new FakeIpc();
  serveCitations(
    ipc,
    { library, owner: () => owner },
    {
      writeClipboard: (text) => {
        clipboard.push(text);
        return Promise.resolve();
      },
      chooseNoteFile: (name) => {
        asked.push(name);
        return Promise.resolve(`/notes/${name}`);
      },
      writeText: (path, text) => {
        written.set(path, text);
        return Promise.resolve();
      },
      ...overrides,
    },
  );
  return { ipc, paperId: paper.value.id, annotationId: annotation.value.id, clipboard, written, asked };
}

describe("citation calls", () => {
  it("puts a paper's APA reference on the clipboard and returns it", async () => {
    const { ipc, paperId, clipboard } = serve();
    const outcome = await ipc.invoke(citationChannels.copyCitation, { paperId, style: "apa" });
    expect(outcome).toEqual({ ok: true, text: "Lovelace, A. (2021). Digital twins." });
    expect(clipboard).toEqual(["Lovelace, A. (2021). Digital twins."]);
  });

  it("puts nothing on the clipboard when the paper is missing", async () => {
    const { ipc, clipboard } = serve();
    const outcome = await ipc.invoke(citationChannels.copyCitation, { paperId: "missing", style: "bibtex" });
    expect(outcome).toEqual({ ok: false, message: "書庫裡找不到這篇論文" });
    expect(clipboard).toEqual([]);
  });

  it("refuses a request it cannot read", async () => {
    const { ipc } = serve();
    await expect(ipc.invoke(citationChannels.copyCitation, { paperId: "x", style: "mla" })).rejects.toThrow(TypeError);
    await expect(ipc.invoke(citationChannels.copyQuote, 3)).rejects.toThrow(TypeError);
  });

  it("copies a highlight with its citation and page", async () => {
    const { ipc, annotationId, clipboard } = serve();
    const outcome = await ipc.invoke(citationChannels.copyQuote, annotationId);
    expect(outcome).toEqual({ ok: true, text: "\"Twins mirror plants.\" (Lovelace, 2021, p. 3)" });
    expect(clipboard).toEqual(["\"Twins mirror plants.\" (Lovelace, 2021, p. 3)"]);
  });

  it("saves the note as Markdown where the member chose", async () => {
    const { ipc, paperId, written, asked } = serve();
    const outcome = await ipc.invoke(citationChannels.exportNote, paperId);
    expect(asked).toEqual(["Digital twins.md"]);
    expect(outcome).toEqual({ state: "saved", path: "/notes/Digital twins.md" });
    expect(written.get("/notes/Digital twins.md")).toContain("> Twins mirror plants.\n>\n> (Lovelace, 2021, p. 3)");
    expect(written.get("/notes/Digital twins.md")?.startsWith("# Digital twins\n")).toBe(true);
  });

  it("writes nothing when the member cancels the save dialog", async () => {
    const { ipc, paperId, written } = serve({ chooseNoteFile: () => Promise.resolve(undefined) });
    expect(await ipc.invoke(citationChannels.exportNote, paperId)).toEqual({ state: "cancelled" });
    expect(written.size).toBe(0);
  });

  it("reports a file that could not be written", async () => {
    const { ipc, paperId } = serve({ writeText: () => Promise.reject(new Error("disk full")) });
    expect(await ipc.invoke(citationChannels.exportNote, paperId)).toEqual({ state: "failed", message: "disk full" });
  });

  it("reports a missing paper without asking where to save", async () => {
    const { ipc, asked } = serve();
    expect(await ipc.invoke(citationChannels.exportNote, "missing")).toEqual({ state: "failed", message: "書庫裡找不到這篇論文" });
    expect(asked).toEqual([]);
  });
});
