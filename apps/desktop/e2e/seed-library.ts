import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { addPaper, ensureMember, openLibrary, proposeClaims, startJob, verifyClaim } from "@kowhai/core";
import { deviceFileName, encodeDeviceFile, sha256Of } from "@kowhai/sync";
import * as Y from "yjs";

export function writeSeedDevice(folder: string, deviceId: string, titles: readonly string[]): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-14T00:00:00.000Z", newId: () => `${deviceId}-${(next += 1)}` });
  const member = ensureMember(library, { id: deviceId, name: deviceId, color: "#1F3B2D" });
  if (!member.ok) {
    throw new Error(member.message);
  }
  for (const title of titles) {
    const added = addPaper(library, member.value.id, { csl: { type: "article-journal", title } });
    if (!added.ok) {
      throw new Error(added.message);
    }
  }
  writeFileSync(join(folder, deviceFileName(deviceId)), encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}

export interface SeedClaim {
  readonly text: string;
  readonly page: number;
  readonly exact: string;
  readonly confirmed: boolean;
}

export function writeClaimLibrary(file: string, paper: { readonly title: string; readonly pdf: Uint8Array }, claims: readonly SeedClaim[]): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-17T00:00:00.000Z", newId: () => `seed-${String((next += 1))}` });
  const owner = ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" });
  if (!owner.ok) {
    throw new Error(owner.message);
  }
  const added = addPaper(library, owner.value.id, { csl: { type: "article-journal", title: paper.title }, sha256: sha256Of(paper.pdf) });
  if (!added.ok) {
    throw new Error(added.message);
  }
  const job = startJob(library, owner.value.id, { kind: "extract-claims", paperIds: [added.value.id] });
  if (!job.ok) {
    throw new Error(job.message);
  }
  const proposed = proposeClaims(library, {
    jobId: job.value.id,
    paperId: added.value.id,
    claims: claims.map((claim) => ({ text: claim.text, page: claim.page, quote: { exact: claim.exact, prefix: "", suffix: "" }, quoteCheck: "matched" as const })),
  });
  if (!proposed.ok) {
    throw new Error(proposed.message);
  }
  proposed.value.forEach((claim, index) => {
    if (claims[index]?.confirmed === true) {
      const verified = verifyClaim(library, claim, owner.value);
      if (!verified.ok) {
        throw new Error(verified.message);
      }
    }
  });
  writeFileSync(file, encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}

export function writeRelatedLibrary(file: string, paper: { readonly title: string; readonly doi: string; readonly abstract: string }): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-20T00:00:00.000Z", newId: () => `seed-${String((next += 1))}` });
  const owner = ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" });
  if (!owner.ok) {
    throw new Error(owner.message);
  }
  const added = addPaper(library, owner.value.id, {
    csl: { type: "article-journal", title: paper.title, author: [{ family: "Lindqvist", given: "Erik" }], issued: { "date-parts": [[2023]] }, abstract: paper.abstract },
    doi: paper.doi,
  });
  if (!added.ok) {
    throw new Error(added.message);
  }
  writeFileSync(file, encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}
