import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, getReadingStatus } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { LibraryHost } from "./library-host";
import { libraryPapersSnapshot } from "./library-papers";
import { changeReadingStatus, readingStatusCall } from "./reading-status-calls";

async function host(): Promise<LibraryHost> {
  return LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-reading-")), mode: "off", store: undefined });
}

function paper(library: LibraryHost, title: string): string {
  const added = addPaper(library.library, library.owner().id, { csl: { type: "article-journal", title } });
  if (!added.ok) {
    throw new Error(added.message);
  }
  return added.value.id;
}

describe("changeReadingStatus", () => {
  it("sets the owner's status by hand and shows it in the list of papers", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    const b = paper(library, "Reduced-order models");
    expect(changeReadingStatus(library, { kind: "set", paperId: a, status: "read" })).toEqual({ ok: true, status: "read" });
    expect(getReadingStatus(library.library, library.owner().id, a)).toBe("read");
    const listed = libraryPapersSnapshot(library).papers;
    expect(listed.find((each) => each.id === a)?.reading).toBe("read");
    expect(listed.find((each) => each.id === b)).not.toHaveProperty("reading");
    expect(changeReadingStatus(library, { kind: "set", paperId: a, status: "unread" })).toEqual({ ok: true, status: "unread" });
    expect(libraryPapersSnapshot(library).papers.find((each) => each.id === a)).not.toHaveProperty("reading");
    await library.close();
  });

  it("starts reading an unread paper and leaves a read paper read", async () => {
    const library = await host();
    const a = paper(library, "Thermal striping");
    expect(changeReadingStatus(library, { kind: "start", paperId: a })).toEqual({ ok: true, status: "reading" });
    changeReadingStatus(library, { kind: "set", paperId: a, status: "read" });
    expect(changeReadingStatus(library, { kind: "start", paperId: a })).toEqual({ ok: true, status: "read" });
    await library.close();
  });

  it("says when the paper is gone, in words the user can act on", async () => {
    const library = await host();
    expect(changeReadingStatus(library, { kind: "start", paperId: "gone" })).toEqual({ ok: false, message: "找不到這篇論文，可能已經在另一台電腦刪掉了" });
    await library.close();
  });

  it("checks its input", () => {
    expect(readingStatusCall.parse({ kind: "set", paperId: "p1", status: "read" })).toEqual({ kind: "set", paperId: "p1", status: "read" });
    expect(readingStatusCall.parse({ kind: "set", paperId: "p1", status: "maybe" })).toBeUndefined();
  });
});
