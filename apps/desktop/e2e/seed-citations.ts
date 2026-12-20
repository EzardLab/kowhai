import { writeFileSync } from "node:fs";
import { addAnnotation, addPaper, ensureMember, openLibrary, paperNote, proposeClaims, startJob, verifyClaim } from "@kowhai/core";
import { encodeDeviceFile, sha256Of } from "@kowhai/sync";
import * as Y from "yjs";

export const citedPaper = {
  title: "Sixth page study",
  apa: "Lovelace, A., & Babbage, C. (2021). Sixth page study. Journal of Engines, 3, 1–8. https://doi.org/10.1234/engines.2021.6",
  quote: "\"Quote this line from the sixth page.\" (Lovelace & Babbage, 2021, p. 6)",
  note: "Engines can weave patterns.",
  claim: "第六頁說明了引擎。",
} as const;

function must<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

export function writeCitationLibrary(file: string, pdf: Uint8Array): void {
  const doc = new Y.Doc();
  let next = 0;
  const library = openLibrary(doc, { now: () => "2026-12-20T00:00:00.000Z", newId: () => `seed-${String((next += 1))}` });
  const owner = must(ensureMember(library, { id: "owner", name: "Owner", color: "#F2B705" }));
  const paper = must(
    addPaper(library, owner.id, {
      csl: {
        type: "article-journal",
        title: citedPaper.title,
        author: [
          { given: "Ada", family: "Lovelace" },
          { given: "Charles", family: "Babbage" },
        ],
        "container-title": "Journal of Engines",
        volume: "3",
        page: "1-8",
        issued: { "date-parts": [[2021]] },
      },
      doi: "10.1234/engines.2021.6",
      sha256: sha256Of(pdf),
    }),
  );
  must(
    addAnnotation(library, owner.id, {
      paperId: paper.id,
      kind: "highlight",
      page: 5,
      rects: [[72, 400, 400, 412]],
      quote: { exact: "Quote this line from the sixth page.", prefix: "", suffix: "" },
      color: "#ffd400",
    }),
  );
  const job = must(startJob(library, owner.id, { kind: "extract-claims", paperIds: [paper.id] }));
  const [claim] = must(
    proposeClaims(library, {
      jobId: job.id,
      paperId: paper.id,
      claims: [{ text: citedPaper.claim, page: 5, quote: { exact: "Quote this line from the sixth page.", prefix: "", suffix: "" }, quoteCheck: "matched" }],
    }),
  );
  if (claim === undefined) {
    throw new Error("No claim was proposed");
  }
  must(verifyClaim(library, claim, owner));
  const note = paperNote(library, paper.id);
  if (note === undefined) {
    throw new Error("The paper has no note");
  }
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.insert(0, [new Y.XmlText(citedPaper.note)]);
  note.insert(0, [paragraph]);
  writeFileSync(file, encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
}
