import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addAnnotation, addPaper, addToPaperCollection, createPaperCollection, setPaperFile } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { isLibraryPapersSnapshot } from "../shared/bridge";
import { LibraryHost } from "./library-host";
import { libraryPapersSnapshot, listPapersCall } from "./library-papers";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-papers-")), mode: "off", store: undefined });
}

describe("library papers for the renderer", () => {
  it("lists papers with the notes the owner can see", async () => {
    const library = await host();
    const owner = library.owner().id;
    const added = addPaper(library.library, owner, {
      csl: { type: "article-journal", title: "Digital twins", "container-title": "Nucl. Eng. Des." },
      doi: "10.1000/twins",
    });
    if (!added.ok) {
      throw new Error(added.error);
    }
    addAnnotation(library.library, owner, { paperId: added.value.id, kind: "highlight", page: 0, rects: [], color: "#ffd400" });
    addAnnotation(library.library, owner, { paperId: added.value.id, kind: "note", page: 1, rects: [], color: "#2ea8e5", visibility: "private" });

    const folder = createPaperCollection(library.library, owner, "Reactors");
    if (!folder.ok) {
      throw new Error(folder.message);
    }
    addToPaperCollection(library.library, folder.value.id, [added.value.id]);

    const snapshot = libraryPapersSnapshot(library);
    expect(snapshot).toEqual({
      papers: [{ id: added.value.id, csl: { type: "article-journal", title: "Digital twins", "container-title": "Nucl. Eng. Des." }, doi: "10.1000/twins", hasPdf: false }],
      annotations: [{ paperId: added.value.id }, { paperId: added.value.id }],
      claims: [],
      collections: [{ id: folder.value.id, name: "Reactors", paperIds: [added.value.id] }],
    });
    expect(isLibraryPapersSnapshot(structuredClone(snapshot))).toBe(true);
    setPaperFile(library.library, added.value.id, { sha256: "a".repeat(64) });
    expect(libraryPapersSnapshot(library).papers.map((paper) => paper.hasPdf)).toEqual([true]);
    await library.close();
  });

  it("takes no input", () => {
    expect(listPapersCall.parse(undefined)).toBe(true);
    expect(listPapersCall.parse({ all: true })).toBeUndefined();
  });
});
