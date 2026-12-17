import { addAnnotation, addPaper, getPaper, listAnnotations, listMembers, listPapers, removeAnnotation, updateAnnotation, type Annotation, type Paper, type Result } from "@kowhai/core";
import {
  parseAddRequest,
  parseAnnotationId,
  parsePaperId,
  parsePaperRequest,
  parseUpdateRequest,
  readerChannels,
  type ReaderAnnotationRecord,
  type ReaderPaper,
  type StoredPaperResult,
} from "../shared/reader";
import { sha256Of } from "@kowhai/sync";
import { serveLibraryCall, type IpcHandle } from "./library-calls";
import type { LibraryHost } from "./library-host";

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

function toRecord(annotation: Annotation): ReaderAnnotationRecord {
  return {
    id: annotation.id,
    kind: annotation.kind,
    page: annotation.page,
    rects: annotation.rects,
    ...(annotation.quote === undefined ? {} : { quote: annotation.quote }),
    ...(annotation.fontSize === undefined ? {} : { fontSize: annotation.fontSize }),
    ...(annotation.rotation === undefined ? {} : { rotation: annotation.rotation }),
    ...(annotation.ink === undefined ? {} : { ink: annotation.ink }),
    color: annotation.color,
    comment: annotation.comment,
    authorId: annotation.authorId,
    createdAt: annotation.createdAt,
    updatedAt: annotation.updatedAt,
  };
}

export function titleFromFileName(fileName: string): string {
  const title = fileName.replace(/\.pdf$/iu, "").trim();
  return title === "" ? fileName : title;
}

function readerPaper(host: LibraryHost, paper: Paper): ReaderPaper {
  const viewer = host.owner();
  return {
    paperId: paper.id,
    title: paper.csl.title,
    viewerId: viewer.id,
    members: listMembers(host.library).map((member) => ({ id: member.id, name: member.name })),
    annotations: listAnnotations(host.library, paper.id, viewer.id).map(toRecord),
  };
}

export async function openStoredPaper(host: LibraryHost, paperId: string): Promise<StoredPaperResult> {
  const paper = getPaper(host.library, paperId);
  if (paper === undefined) {
    return { kind: "unknown" };
  }
  if (paper.sha256 === undefined) {
    return { kind: "no-pdf", title: paper.csl.title };
  }
  const content = await host.readPaperFile(paper.sha256);
  if (content === undefined) {
    return { kind: "not-here", title: paper.csl.title };
  }
  return { kind: "opened", fileName: `${paper.csl.title}.pdf`, content, paper: readerPaper(host, paper) };
}

export function serveReader(ipc: IpcHandle, host: LibraryHost): void {
  serveLibraryCall(ipc, host, {
    channel: readerChannels.openPaper,
    parse: parsePaperRequest,
    run: async (each, request): Promise<ReaderPaper> => {
      if (sha256Of(request.content) !== request.sha256) {
        throw new Error("The PDF does not match its hash");
      }
      await each.savePaperFile(request.content);
      const known = listPapers(each.library).find((paper) => paper.sha256 === request.sha256);
      const paper =
        known ?? valueOf(addPaper(each.library, each.owner().id, { csl: { type: "article-journal", title: titleFromFileName(request.fileName) }, sha256: request.sha256 }));
      return readerPaper(each, paper);
    },
  });
  serveLibraryCall(ipc, host, {
    channel: readerChannels.openStoredPaper,
    parse: parsePaperId,
    run: openStoredPaper,
  });
  serveLibraryCall(ipc, host, {
    channel: readerChannels.addAnnotation,
    parse: parseAddRequest,
    run: (each, { paperId, draft }) =>
      toRecord(
        valueOf(
          addAnnotation(each.library, each.owner().id, {
            paperId,
            kind: draft.kind,
            page: draft.page,
            rects: draft.rects.map((rect): [number, number, number, number] => [rect[0], rect[1], rect[2], rect[3]]),
            ...(draft.quote === undefined ? {} : { quote: draft.quote }),
            ...(draft.fontSize === undefined ? {} : { fontSize: draft.fontSize }),
            ...(draft.rotation === undefined ? {} : { rotation: draft.rotation }),
            ...(draft.ink === undefined ? {} : { ink: { width: draft.ink.width, paths: draft.ink.paths.map((path) => [...path]) } }),
            color: draft.color,
            comment: draft.comment,
          }),
        ),
      ),
  });
  serveLibraryCall(ipc, host, {
    channel: readerChannels.updateAnnotation,
    parse: parseUpdateRequest,
    run: (each, request) => toRecord(valueOf(updateAnnotation(each.library, request.id, request.change))),
  });
  serveLibraryCall(ipc, host, {
    channel: readerChannels.removeAnnotation,
    parse: parseAnnotationId,
    run: (each, id) => {
      valueOf(removeAnnotation(each.library, id));
    },
  });
}
