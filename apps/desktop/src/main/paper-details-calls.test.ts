import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, getPaper } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { LibraryHost } from "./library-host";
import { changePaperDetails, readPaperDetails } from "./paper-details-calls";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-paper-details-")), mode: "off", store: undefined });
}

function paper(library: LibraryHost): string {
  const added = addPaper(library.library, library.owner().id, {
    csl: {
      type: "article-journal",
      title: "Old title",
      author: [{ family: "Smith", given: "Ann" }, { literal: "Huldra Team" }],
      issued: { "date-parts": [[2019, 4]] },
      "container-title": "Journal of Old Things",
      "container-title-short": "J. Old",
      DOI: "10.1000/OLD",
    },
    doi: "10.1000/old",
  });
  if (!added.ok) {
    throw new Error(added.message);
  }
  return added.value.id;
}

describe("readPaperDetails", () => {
  it("gives the details the form edits, with nothing marked as changed after an import", async () => {
    const library = await host();
    const id = paper(library);
    expect(readPaperDetails(library, id)).toEqual({
      values: {
        title: "Old title",
        authors: [{ family: "Smith", given: "Ann" }, { literal: "Huldra Team" }],
        year: 2019,
        venue: "Journal of Old Things",
        doi: "10.1000/OLD",
        abstract: null,
      },
      edits: {},
    });
    expect(readPaperDetails(library, "gone")).toBeNull();
    await library.close();
  });
});

describe("changePaperDetails", () => {
  it("saves the edit as the library's owner and says who changed which detail", async () => {
    const library = await host();
    const id = paper(library);
    expect(changePaperDetails(library, { paperId: id, edit: { title: "New title", year: 2024, abstract: "Short." } })).toEqual({ ok: true });
    expect(getPaper(library.library, id)?.csl.title).toBe("New title");
    const view = readPaperDetails(library, id);
    expect(view?.values).toMatchObject({ title: "New title", year: 2024, abstract: "Short." });
    expect(Object.keys(view?.edits ?? {}).sort()).toEqual(["abstract", "title", "year"]);
    expect(view?.edits.title?.by).toBe(library.owner().name);
    expect(view?.edits.title?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
    await library.close();
  });

  it("goes back to the imported value of each detail it is told to reset", async () => {
    const library = await host();
    const id = paper(library);
    expect(changePaperDetails(library, { paperId: id, edit: { venue: "Journal of Old Thing", year: 2020 } })).toEqual({ ok: true });
    expect(changePaperDetails(library, { paperId: id, edit: { doi: null }, reset: ["venue"] })).toEqual({ ok: true });
    const view = readPaperDetails(library, id);
    expect(view?.values).toMatchObject({ venue: "Journal of Old Things", year: 2020, doi: null });
    expect(Object.keys(view?.edits ?? {}).sort()).toEqual(["doi", "year"]);
    expect(changePaperDetails(library, { paperId: "gone", edit: {}, reset: ["venue"] })).toEqual({
      ok: false,
      message: "找不到這篇論文，可能已經在另一台電腦刪掉了",
    });
    await library.close();
  });

  it("says why it did not save, in words the user can act on", async () => {
    const library = await host();
    const id = paper(library);
    expect(changePaperDetails(library, { paperId: id, edit: { doi: "not a doi" } })).toEqual({ ok: false, message: "有欄位的格式不對，沒有儲存" });
    expect(changePaperDetails(library, { paperId: "gone", edit: { title: "x" } })).toEqual({
      ok: false,
      message: "找不到這篇論文，可能已經在另一台電腦刪掉了",
    });
    expect(readPaperDetails(library, id)?.edits).toEqual({});
    await library.close();
  });
});
