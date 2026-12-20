import { getReadingStatus, listAnnotations, listClaims, listPaperCollections, listPapers } from "@kowhai/core";
import { ipcChannels, type LibraryPapersSnapshot } from "../shared/bridge";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

export function libraryPapersSnapshot(host: LibraryHost): LibraryPapersSnapshot {
  const viewerId = host.owner().id;
  const papers = listPapers(host.library);
  return {
    papers: papers.map((paper) => {
      const reading = getReadingStatus(host.library, viewerId, paper.id);
      return {
        id: paper.id,
        csl: paper.csl,
        hasPdf: paper.sha256 !== undefined,
        ...(paper.doi === undefined ? {} : { doi: paper.doi }),
        ...(paper.arxivId === undefined ? {} : { arxivId: paper.arxivId }),
        ...(reading === "unread" ? {} : { reading }),
      };
    }),
    collections: listPaperCollections(host.library).map((found) => ({
      id: found.id,
      name: found.name,
      ...(found.parentId === undefined ? {} : { parentId: found.parentId }),
      paperIds: found.paperIds,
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
