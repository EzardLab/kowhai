import { editPaperDetails, getMember, getPaper, paperDetailEdits, resetPaperDetails, type LibraryError, type Paper } from "@kowhai/core";
import {
  paperDetailNames,
  paperDetailsChannels,
  parsePaperDetailsChange,
  parsePaperId,
  type PaperAuthorInput,
  type PaperDetailEditNote,
  type PaperDetailName,
  type PaperDetailsChange,
  type PaperDetailsOutcome,
  type PaperDetailsView,
} from "../shared/paper-details-api";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function author(value: unknown): PaperAuthorInput | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const literal = text(value["literal"]);
  if (literal !== null) {
    return { literal };
  }
  const family = text(value["family"]);
  const given = text(value["given"]);
  if (family === null) {
    return given === null ? undefined : { literal: given };
  }
  return given === null ? { family } : { family, given };
}

function authorsOf(csl: Paper["csl"]): PaperAuthorInput[] {
  const list = csl["author"];
  return Array.isArray(list) ? list.map(author).filter((each) => each !== undefined) : [];
}

function yearOf(issued: unknown): number | null {
  if (!isRecord(issued)) {
    return null;
  }
  const parts = issued["date-parts"];
  const year: unknown = Array.isArray(parts) && Array.isArray(parts[0]) ? parts[0][0] : undefined;
  return typeof year === "number" && Number.isInteger(year) ? year : null;
}

export function readPaperDetails(host: LibraryHost, paperId: string): PaperDetailsView | null {
  const paper = getPaper(host.library, paperId);
  if (paper === undefined) {
    return null;
  }
  const { csl } = paper;
  const stored = paperDetailEdits(host.library, paperId);
  const edits: Partial<Record<PaperDetailName, PaperDetailEditNote>> = {};
  for (const name of paperDetailNames) {
    const edit = stored[name];
    if (edit !== undefined) {
      edits[name] = { by: getMember(host.library, edit.by)?.name ?? "另一位成員", at: edit.at };
    }
  }
  return {
    values: {
      title: csl.title,
      authors: authorsOf(csl),
      year: yearOf(csl["issued"]),
      venue: text(csl["container-title"]),
      doi: text(csl["DOI"]) ?? paper.doi ?? null,
      abstract: text(csl["abstract"]),
    },
    edits,
  };
}

function message(error: LibraryError): string {
  switch (error) {
    case "paper-not-found":
      return "找不到這篇論文，可能已經在另一台電腦刪掉了";
    case "invalid-input":
      return "有欄位的格式不對，沒有儲存";
    default:
      return "沒辦法改這篇論文的資料";
  }
}

export function changePaperDetails(host: LibraryHost, change: PaperDetailsChange): PaperDetailsOutcome {
  if (change.reset !== undefined && change.reset.length > 0) {
    const reset = resetPaperDetails(host.library, change.paperId, change.reset);
    if (!reset.ok) {
      return { ok: false, message: message(reset.error) };
    }
  }
  const result = editPaperDetails(host.library, host.owner().id, change.paperId, change.edit);
  return result.ok ? { ok: true } : { ok: false, message: message(result.error) };
}

export const paperDetailsCall: LibraryCall<string, PaperDetailsView | null> = {
  channel: paperDetailsChannels.read,
  parse: parsePaperId,
  run: readPaperDetails,
};

export const editPaperDetailsCall: LibraryCall<PaperDetailsChange, PaperDetailsOutcome> = {
  channel: paperDetailsChannels.edit,
  parse: parsePaperDetailsChange,
  run: changePaperDetails,
};
