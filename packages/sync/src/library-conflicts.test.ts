import {
  addAnnotation,
  addPaper,
  ensureMember,
  finishJob,
  getAnnotation,
  getMember,
  isPendingClaim,
  listAnnotations,
  listClaims,
  listMembers,
  listPapers,
  openLibrary,
  proposeClaims,
  rejectClaim,
  removePaper,
  setPaperFile,
  startJob,
  updateAnnotation,
  verifyClaim,
  type Library,
  type Member,
  type Result,
} from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { GoogleDriveStore } from "./google-drive-store";
import { LibrarySync } from "./library-sync";
import { FakeDrive } from "./testing";

interface Computer {
  readonly library: Library;
  readonly sync: LibrarySync;
  readonly owner: Member;
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error}: ${result.message}`);
  }
  return result.value;
}

function computer(drive: FakeDrive, name: string): Computer {
  const doc = new Y.Doc();
  let clock = 0;
  let ids = 0;
  const library = openLibrary(doc, {
    now: () => new Date(Date.UTC(2026, 11, 13, 0, 0, clock++)).toISOString(),
    newId: () => `${name}-${String(ids++)}`,
  });
  const store = new GoogleDriveStore({
    folderName: "Kowhai",
    libraryId: "default",
    fetch: drive.fetch,
    getAccessToken: () => Promise.resolve(drive.validToken),
  });
  const owner = value(ensureMember(library, { id: "owner", name: "Ezard", color: "#F2B705" }));
  return { library, sync: new LibrarySync({ doc, deviceId: name, store }), owner };
}

async function syncAll(...computers: readonly Computer[]): Promise<void> {
  for (let round = 0; round < 2; round += 1) {
    for (const each of computers) {
      const result = await each.sync.sync();
      if (!result.ok) {
        throw new Error(result.message);
      }
    }
  }
}

function paper(library: Library, by: string, title: string): string {
  return value(addPaper(library, by, { csl: { type: "article-journal", title }, doi: `10.1234/${title}` })).id;
}

function highlight(library: Library, by: string, paperId: string): string {
  return value(
    addAnnotation(library, by, { paperId, kind: "highlight", page: 1, rects: [[1, 2, 3, 4]], color: "#F2B705" }),
  ).id;
}

describe("conflicts between two computers on one library", () => {
  it("ends with one owner when both computers add the owner", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    await syncAll(laptop, desktop);
    expect(listMembers(laptop.library).map((member) => member.id)).toEqual(["owner"]);
    expect(listMembers(desktop.library)).toEqual(listMembers(laptop.library));
  });

  it("keeps papers and annotations added offline on both computers", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    await syncAll(laptop, desktop);
    drive.setOffline(true);
    const onLaptop = paper(laptop.library, "owner", "digital-twins");
    const onDesktop = paper(desktop.library, "owner", "surrogate-models");
    highlight(laptop.library, "owner", onLaptop);
    highlight(desktop.library, "owner", onDesktop);
    drive.setOffline(false);
    await syncAll(laptop, desktop);
    expect(listPapers(laptop.library).map((each) => each.id).sort()).toEqual([onDesktop, onLaptop].sort());
    expect(listPapers(desktop.library)).toEqual(listPapers(laptop.library));
    expect(listAnnotations(desktop.library, onLaptop, "owner")).toEqual(listAnnotations(laptop.library, onLaptop, "owner"));
    expect(listAnnotations(laptop.library, onDesktop, "owner")).toHaveLength(1);
  });

  it("keeps both edits when two computers change different fields of one annotation", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    const paperId = paper(laptop.library, "owner", "p");
    const annotationId = highlight(laptop.library, "owner", paperId);
    await syncAll(laptop, desktop);
    drive.setOffline(true);
    value(updateAnnotation(laptop.library, annotationId, { color: "#1F3B2D" }));
    value(updateAnnotation(desktop.library, annotationId, { comment: "check eq. 3" }));
    drive.setOffline(false);
    await syncAll(laptop, desktop);
    expect(getAnnotation(laptop.library, annotationId)).toMatchObject({ color: "#1F3B2D", comment: "check eq. 3" });
    expect(getAnnotation(desktop.library, annotationId)).toEqual(getAnnotation(laptop.library, annotationId));
  });

  it("settles on the same value when two computers change the same field", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    const paperId = paper(laptop.library, "owner", "p");
    const annotationId = highlight(laptop.library, "owner", paperId);
    await syncAll(laptop, desktop);
    drive.setOffline(true);
    value(updateAnnotation(laptop.library, annotationId, { comment: "from laptop" }));
    value(updateAnnotation(desktop.library, annotationId, { comment: "from desktop" }));
    drive.setOffline(false);
    await syncAll(laptop, desktop);
    const settled = getAnnotation(laptop.library, annotationId)?.comment;
    expect(["from laptop", "from desktop"]).toContain(settled);
    expect(getAnnotation(desktop.library, annotationId)?.comment).toBe(settled);
  });

  it("agrees when one computer removes a paper the other is annotating", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    const paperId = paper(laptop.library, "owner", "p");
    await syncAll(laptop, desktop);
    drive.setOffline(true);
    value(removePaper(laptop.library, paperId));
    highlight(desktop.library, "owner", paperId);
    drive.setOffline(false);
    await syncAll(laptop, desktop);
    expect(listPapers(laptop.library)).toEqual([]);
    expect(listPapers(desktop.library)).toEqual([]);
    expect(listAnnotations(desktop.library, paperId, "owner")).toEqual(listAnnotations(laptop.library, paperId, "owner"));
  });

  it("ends with one review, the same on both, when two computers review one claim offline", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    const paperId = paper(laptop.library, "owner", "p");
    const job = value(startJob(laptop.library, "owner", { kind: "extract-claims", paperIds: [paperId] }));
    const [claim] = value(
      proposeClaims(laptop.library, {
        jobId: job.id,
        paperId,
        claims: [{ text: "Twins cut cost", page: 2, quote: { exact: "cut cost", prefix: "Twins ", suffix: " a lot" } }],
      }),
    );
    value(finishJob(laptop.library, job.id, { outcome: "succeeded" }));
    await syncAll(laptop, desktop);
    if (claim === undefined) {
      throw new Error("no claim");
    }
    const owner = getMember(desktop.library, "owner");
    const pendingOnDesktop = listClaims(desktop.library).find((each) => each.id === claim.id);
    if (owner === undefined || pendingOnDesktop === undefined || !isPendingClaim(pendingOnDesktop)) {
      throw new Error("claim did not sync");
    }
    drive.setOffline(true);
    value(verifyClaim(laptop.library, claim, laptop.owner));
    value(rejectClaim(desktop.library, pendingOnDesktop, owner, "quote is on page 3"));
    drive.setOffline(false);
    await syncAll(laptop, desktop);
    const onLaptop = listClaims(laptop.library);
    expect(onLaptop).toHaveLength(1);
    expect(["verified", "rejected"]).toContain(onLaptop[0]?.state);
    expect(listClaims(desktop.library)).toEqual(onLaptop);
  });

  it("keeps the paper file details when two computers set them offline", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    const paperId = paper(laptop.library, "owner", "p");
    await syncAll(laptop, desktop);
    drive.setOffline(true);
    value(setPaperFile(laptop.library, paperId, { sha256: "a".repeat(64) }));
    value(setPaperFile(desktop.library, paperId, { pageCount: 12 }));
    drive.setOffline(false);
    await syncAll(laptop, desktop);
    expect(listPapers(laptop.library)[0]).toMatchObject({ sha256: "a".repeat(64), pageCount: 12 });
    expect(listPapers(desktop.library)).toEqual(listPapers(laptop.library));
  });

  it("gives a new computer the whole library, and keeps it after the person deletes a device file", async () => {
    const drive = new FakeDrive();
    const laptop = computer(drive, "laptop");
    const desktop = computer(drive, "desktop");
    const paperId = paper(laptop.library, "owner", "p");
    await syncAll(laptop, desktop);
    highlight(desktop.library, "owner", paperId);
    await syncAll(laptop, desktop);
    drive.trash("device-laptop.kowhai");
    const fresh = computer(drive, "new-laptop");
    await syncAll(fresh);
    expect(listPapers(fresh.library).map((each) => each.id)).toEqual([paperId]);
    expect(listAnnotations(fresh.library, paperId, "owner")).toHaveLength(1);
    await syncAll(laptop);
    expect(drive.fileNames()).toContain("device-laptop.kowhai");
  });
});
