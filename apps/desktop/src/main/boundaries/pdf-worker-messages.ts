import {
  maxMetadataCharacters,
  maxMetadataTexts,
  maxReplyPages,
  shortMessage,
  tooMuchText,
  type PdfTask,
  type PdfTitleMetadata,
  type PdfWorkerAnswer,
  type PdfWorkerError,
  type PdfWorkerReply,
  type PdfWorkerRequest,
} from "../pdf-worker-protocol";

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : undefined;
}

function wholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTask(value: unknown): value is PdfTask {
  return value === "pages" || value === "count" || value === "metadata";
}

export function parsePdfWorkerRequest(value: unknown): PdfWorkerRequest | undefined {
  const request = fields(value);
  if (request === undefined || !wholeNumber(request["id"]) || !isTask(request["task"]) || !(request["bytes"] instanceof Uint8Array)) {
    return undefined;
  }
  return { id: request["id"], task: request["task"], bytes: request["bytes"] };
}

function parseWorkerError(value: unknown): PdfWorkerError | undefined {
  const error = fields(value);
  switch (error?.["kind"]) {
    case "password":
      return { kind: "password" };
    case "not-a-pdf":
      return { kind: "not-a-pdf" };
    case "unreadable":
      return typeof error["message"] === "string" ? { kind: "unreadable", message: shortMessage(error["message"]) } : undefined;
    case "too-many-pages":
      return wholeNumber(error["pages"]) && wholeNumber(error["limit"]) ? { kind: "too-many-pages", pages: error["pages"], limit: error["limit"] } : undefined;
    case "too-much-text":
      return wholeNumber(error["characters"]) && wholeNumber(error["limit"])
        ? { kind: "too-much-text", characters: error["characters"], limit: error["limit"] }
        : undefined;
    case "too-large":
      return wholeNumber(error["bytes"]) && wholeNumber(error["limit"]) ? { kind: "too-large", bytes: error["bytes"], limit: error["limit"] } : undefined;
    default:
      return undefined;
  }
}

function parsePageTexts(pages: unknown): string[] | undefined {
  if (!Array.isArray(pages) || pages.length > maxReplyPages || !pages.every((page) => typeof page === "string")) {
    return undefined;
  }
  return pages.map(String);
}

function parseMetadataTexts(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > maxMetadataTexts || !value.every((text) => typeof text === "string" && text.length <= maxMetadataCharacters)) {
    return undefined;
  }
  return value.map(String);
}

function parseMetadata(value: unknown): PdfTitleMetadata | undefined {
  const metadata = fields(value);
  const titles = parseMetadataTexts(metadata?.["titles"]);
  const makers = parseMetadataTexts(metadata?.["makers"]);
  return titles === undefined || makers === undefined ? undefined : { titles, makers };
}

function parseAnswer(value: unknown, task: PdfTask): PdfWorkerAnswer | undefined {
  const answer = fields(value);
  if (answer?.["ok"] === false) {
    const error = parseWorkerError(answer["error"]);
    return error === undefined ? undefined : { ok: false, error };
  }
  if (answer?.["ok"] !== true || answer["task"] !== task) {
    return undefined;
  }
  const pages = answer["pages"];
  if (task === "pages" || task === "metadata") {
    const texts = parsePageTexts(pages);
    if (texts === undefined) {
      return undefined;
    }
    const refused = tooMuchText(texts);
    if (refused !== undefined) {
      return { ok: false, error: refused };
    }
    if (task === "pages") {
      return { task, ok: true, pages: texts };
    }
    const metadata = parseMetadata(answer["metadata"]);
    return metadata === undefined ? undefined : { task, ok: true, pages: texts, metadata };
  }
  return pages === undefined || wholeNumber(pages) ? { task, ok: true, pages } : undefined;
}

export function parsePdfWorkerReply(value: unknown, task: PdfTask): PdfWorkerReply | undefined {
  const reply = fields(value);
  if (reply === undefined || !wholeNumber(reply["id"])) {
    return undefined;
  }
  const answer = parseAnswer(reply["answer"], task);
  return answer === undefined ? undefined : { id: reply["id"], answer };
}
