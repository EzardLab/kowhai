import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, listPapers } from "@kowhai/core";
import { sha256Of } from "@kowhai/sync";
import { describe, expect, it } from "vitest";
import { parsePaper, parseRecord, parseStoredPaperResult, readerChannels, type ReaderAnnotationDraft } from "../shared/reader";
import type { IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";
import { serveReader, titleFromFileName } from "./reader-calls";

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

const pdf = new TextEncoder().encode("%PDF-1.7 digital twins");
const sha = sha256Of(pdf);

const draft: ReaderAnnotationDraft = {
  kind: "highlight",
  page: 0,
  rects: [[10, 20, 110, 32]],
  quote: { exact: "People and agents read", prefix: "", suffix: " papers together" },
  color: "#ffd400",
  comment: "",
};

async function served(dataDir?: string): Promise<{ readonly host: LibraryHost; readonly ipc: FakeIpc; readonly dataDir: string }> {
  const dir = dataDir ?? (await mkdtemp(join(tmpdir(), "kowhai-reader-")));
  const host = await LibraryHost.open({ dataDir: dir, mode: "off", store: undefined, saveDelayMs: 0 });
  const ipc = new FakeIpc();
  serveReader(ipc, host);
  return { host, ipc, dataDir: dir };
}

async function openPaper(ipc: FakeIpc, fileName = "Digital twins.pdf") {
  const paper = parsePaper(await ipc.invoke(readerChannels.openPaper, { sha256: sha, fileName, content: pdf }));
  if (paper === undefined) {
    throw new Error("openPaper returned an unexpected shape");
  }
  return paper;
}

describe("reader calls in main", () => {
  it("adds a paper the first time a PDF is opened and finds it by its hash after that", async () => {
    const { host, ipc } = await served();
    const first = await openPaper(ipc);
    expect(first.title).toBe("Digital twins");
    expect(first.annotations).toEqual([]);
    expect(first.members.map((member) => member.id)).toContain(first.viewerId);
    const again = await openPaper(ipc, "renamed copy.pdf");
    expect(again.paperId).toBe(first.paperId);
    expect(listPapers(host.library)).toHaveLength(1);
    await host.close();
  });

  it("adds, recolours and removes an annotation through core, and keeps them after a restart", async () => {
    const { host, ipc, dataDir } = await served();
    const paper = await openPaper(ipc);
    const added = parseRecord(await ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft }));
    expect(added).toMatchObject({ ...draft, authorId: paper.viewerId });
    const second = parseRecord(await ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft: { ...draft, page: 1 } }));
    if (added === undefined || second === undefined) {
      throw new Error("addAnnotation returned an unexpected shape");
    }
    const recoloured = parseRecord(await ipc.invoke(readerChannels.updateAnnotation, { id: added.id, change: { color: "#5fb236" } }));
    expect(recoloured?.color).toBe("#5fb236");
    await ipc.invoke(readerChannels.removeAnnotation, second.id);
    expect((await openPaper(ipc)).annotations.map((each) => [each.id, each.color])).toEqual([[added.id, "#5fb236"]]);
    await host.close();

    const reopened = await served(dataDir);
    expect((await openPaper(reopened.ipc)).annotations.map((each) => [each.id, each.color])).toEqual([[added.id, "#5fb236"]]);
    await reopened.host.close();
  });

  it("keeps text box and ink shapes after a restart", async () => {
    const { host, ipc, dataDir } = await served();
    const paper = await openPaper(ipc);
    const text = { kind: "text", page: 0, rects: [[1, 2, 3, 4]], fontSize: 18, rotation: 90, color: "#2ea8e5", comment: "boxed" };
    const ink = { kind: "ink", page: 1, rects: [[0, 1, 4, 5]], ink: { width: 2, paths: [[1, 2, 3, 4]] }, color: "#ff6666", comment: "" };
    await ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft: text });
    await ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft: ink });
    await host.close();
    const reopened = await served(dataDir);
    expect((await openPaper(reopened.ipc)).annotations).toMatchObject([text, ink]);
    await reopened.host.close();
  });

  it("refuses bad input and passes core's refusals back as errors", async () => {
    const { host, ipc } = await served();
    const paper = await openPaper(ipc);
    await expect(ipc.invoke(readerChannels.openPaper, { sha256: "not-a-hash", fileName: "x.pdf", content: pdf })).rejects.toThrow("Unexpected input");
    await expect(ipc.invoke(readerChannels.openPaper, { sha256: sha, fileName: "x.pdf" })).rejects.toThrow("Unexpected input");
    await expect(ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft: { ...draft, kind: "scribble" } })).rejects.toThrow("Unexpected input");
    await expect(ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft: { ...draft, kind: "ink" } })).rejects.toThrow("An ink annotation needs its strokes");
    await expect(ipc.invoke(readerChannels.addAnnotation, { paperId: "missing", draft })).rejects.toThrow();
    await expect(ipc.invoke(readerChannels.updateAnnotation, { id: "missing", change: { color: "#5fb236" } })).rejects.toThrow();
    await expect(ipc.invoke(readerChannels.removeAnnotation, "")).rejects.toThrow("Unexpected input");
    await host.close();
  });

  it("keeps a copy of each opened PDF under its hash, once", async () => {
    const { host, ipc } = await served();
    await openPaper(ipc);
    await openPaper(ipc, "renamed copy.pdf");
    expect(await host.paperFiles.list()).toEqual([sha]);
    expect(await host.readPaperFile(sha)).toEqual(pdf);
    await host.close();
  });

  it("refuses a PDF whose bytes do not match its hash and keeps nothing", async () => {
    const { host, ipc } = await served();
    const other = new TextEncoder().encode("%PDF-1.7 something else");
    await expect(ipc.invoke(readerChannels.openPaper, { sha256: sha, fileName: "x.pdf", content: other })).rejects.toThrow("does not match its hash");
    expect(await host.paperFiles.list()).toEqual([]);
    expect(listPapers(host.library)).toEqual([]);
    await host.close();
  });

  it("opens a paper from the PDF kept on this computer, with its annotations", async () => {
    const { host, ipc } = await served();
    const paper = await openPaper(ipc);
    await ipc.invoke(readerChannels.addAnnotation, { paperId: paper.paperId, draft });
    const result = parseStoredPaperResult(await ipc.invoke(readerChannels.openStoredPaper, paper.paperId));
    if (result?.kind !== "opened") {
      throw new Error(`Expected the stored PDF to open, got ${JSON.stringify(result)}`);
    }
    expect(result.content).toEqual(pdf);
    expect(result.fileName).toBe("Digital twins.pdf");
    expect(result.paper.paperId).toBe(paper.paperId);
    expect(result.paper.annotations.map((each) => each.quote?.exact)).toEqual([draft.quote?.exact]);
    await host.close();
  });

  it("opens a paper once its PDF arrives from another computer", async () => {
    const { host, ipc } = await served();
    const added = addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: "Synced elsewhere" }, sha256: sha });
    if (!added.ok) {
      throw new Error(added.message);
    }
    expect(parseStoredPaperResult(await ipc.invoke(readerChannels.openStoredPaper, added.value.id))).toEqual({ kind: "not-here", title: "Synced elsewhere" });
    await host.paperFiles.write(pdf);
    const result = parseStoredPaperResult(await ipc.invoke(readerChannels.openStoredPaper, added.value.id));
    expect(result?.kind).toBe("opened");
    expect(result?.kind === "opened" ? result.content : undefined).toEqual(pdf);
    expect(listPapers(host.library)).toHaveLength(1);
    await host.close();
  });

  it("says when a paper has no PDF or is not in the library", async () => {
    const { host, ipc } = await served();
    const added = addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: "Metadata only" } });
    if (!added.ok) {
      throw new Error(added.message);
    }
    expect(parseStoredPaperResult(await ipc.invoke(readerChannels.openStoredPaper, added.value.id))).toEqual({ kind: "no-pdf", title: "Metadata only" });
    expect(parseStoredPaperResult(await ipc.invoke(readerChannels.openStoredPaper, "missing"))).toEqual({ kind: "unknown" });
    await expect(ipc.invoke(readerChannels.openStoredPaper, "")).rejects.toThrow("Unexpected input");
    await host.close();
  });

  it("names a paper after its file", () => {
    expect(titleFromFileName("Smith 2024.PDF")).toBe("Smith 2024");
    expect(titleFromFileName(".pdf")).toBe(".pdf");
  });
});
