import { maxReplyPages, shortMessage, tooMuchText, type PdfTask, type PdfWorkerAnswer, type PdfWorkerError, type PdfWorkerReply, type PdfWorkerRequest } from "../pdf-worker-protocol";

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : undefined;
}

function wholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTask(value: unknown): value is PdfTask {
  return value === "pages" || value === "count";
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
  if (task === "pages") {
    if (!Array.isArray(pages) || pages.length > maxReplyPages || !pages.every((page) => typeof page === "string")) {
      return undefined;
    }
    const texts = pages.map(String);
    const refused = tooMuchText(texts);
    return refused === undefined ? { task, ok: true, pages: texts } : { ok: false, error: refused };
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
