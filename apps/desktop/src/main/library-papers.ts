import { listAnnotations, listClaims, listPapers } from "@kowhai/core";
import { ipcChannels, type LibraryPapersSnapshot } from "../shared/bridge";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

export function libraryPapersSnapshot(host: LibraryHost): LibraryPapersSnapshot {
  const viewerId = host.owner().id;
  const papers = listPapers(host.library);
  return {
    papers: papers.map((paper) => ({
      id: paper.id,
      csl: paper.csl,
      ...(paper.doi === undefined ? {} : { doi: paper.doi }),
      ...(paper.arxivId === undefined ? {} : { arxivId: paper.arxivId }),
    })),
    annotations: papers.flatMap((paper) => listAnnotations(host.library, paper.id, viewerId).map((annotation) => ({ paperId: annotation.paperId }))),
    claims: listClaims(host.library).map((claim) => ({ paperId: claim.paperId, state: claim.state })),
  };
}

export const listPapersCall: LibraryCall<true, LibraryPapersSnapshot> = {
  channel: ipcChannels.libraryListPapers,
  parse: (input) => (input === undefined ? true : undefined),
  run: libraryPapersSnapshot,
};
