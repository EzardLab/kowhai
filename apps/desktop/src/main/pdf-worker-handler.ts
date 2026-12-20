import { countPdfPages, extractPdfPages, extractPdfPagesAndMetadata, type PdfPagesError } from "@kowhai/agent-runner/pdf-pages";
import { boundedMetadata, screenPdfBytes, shortMessage, tooMuchText, type PdfWorkerAnswer, type PdfWorkerError, type PdfWorkerRequest } from "./pdf-worker-protocol";

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function workerError(error: PdfPagesError): PdfWorkerError {
  return error.kind === "unreadable" ? { kind: "unreadable", message: shortMessage(error.message) } : error;
}

async function answer({ task, bytes }: PdfWorkerRequest): Promise<PdfWorkerAnswer> {
  const refused = screenPdfBytes(bytes);
  if (refused !== undefined) {
    return { ok: false, error: refused };
  }
  if (task === "pages") {
    const result = await extractPdfPages(bytes);
    if (!result.ok) {
      return { ok: false, error: workerError(result.error) };
    }
    const tooLong = tooMuchText(result.pages);
    return tooLong === undefined ? { task, ok: true, pages: result.pages } : { ok: false, error: tooLong };
  }
  if (task === "metadata") {
    const result = await extractPdfPagesAndMetadata(bytes);
    if (!result.ok) {
      return { ok: false, error: workerError(result.error) };
    }
    const tooLong = tooMuchText(result.pages);
    return tooLong === undefined ? { task, ok: true, pages: result.pages, metadata: boundedMetadata(result.metadata) } : { ok: false, error: tooLong };
  }
  const result = await countPdfPages(bytes);
  return result.ok ? { task, ok: true, pages: result.pages } : { ok: false, error: { kind: "unreadable", message: shortMessage(result.message) } };
}

export async function answerPdfRequest(request: PdfWorkerRequest): Promise<PdfWorkerAnswer> {
  try {
    return await answer(request);
  } catch (error) {
    return { ok: false, error: { kind: "unreadable", message: shortMessage(describe(error)) } };
  }
}
