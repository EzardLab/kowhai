import { getDocument, PasswordException, VerbosityLevel, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface TextPiece {
  readonly text: string;
  readonly endsLine: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type PdfPagesError =
  | { readonly kind: "password" }
  | { readonly kind: "unreadable"; readonly message: string }
  | { readonly kind: "too-many-pages"; readonly pages: number; readonly limit: number };

export type PdfPagesResult = { readonly ok: true; readonly pages: string[] } | { readonly ok: false; readonly error: PdfPagesError };

export const maxPdfPages = 2000;

const sameLineTolerance = 0.5;
const wordGapRatio = 0.15;

function startsWithSpace(text: string): boolean {
  return /^\s/u.test(text);
}

function endsWithSpace(text: string): boolean {
  return /\s$/u.test(text);
}

export function joinPieces(pieces: readonly TextPiece[]): string {
  let text = "";
  let previous: TextPiece | undefined;
  for (const piece of pieces) {
    if (previous !== undefined && !previous.endsLine && piece.text !== "" && !endsWithSpace(text) && !startsWithSpace(piece.text)) {
      const lineHeight = Math.max(previous.height, piece.height, 1);
      if (Math.abs(piece.y - previous.y) > lineHeight * sameLineTolerance) {
        text += "\n";
      } else if (piece.x - (previous.x + previous.width) > lineHeight * wordGapRatio) {
        text += " ";
      }
    }
    text += piece.text;
    if (piece.endsLine) {
      text += "\n";
    }
    if (piece.text !== "" || piece.endsLine) {
      previous = piece;
    }
  }
  return text;
}

function numberAt(values: readonly unknown[], index: number): number {
  const value = values[index];
  return typeof value === "number" ? value : 0;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export type PdfDocumentOptions = NonNullable<Parameters<typeof getDocument>[0]>;

export function pdfDocumentOptions(bytes: Uint8Array): PdfDocumentOptions {
  return {
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    useWorkerFetch: false,
    useWasm: false,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    verbosity: VerbosityLevel.ERRORS,
  };
}

async function loadWorkerOnThisThread(): Promise<void> {
  if (Reflect.get(globalThis, "pdfjsWorker") === undefined) {
    Reflect.set(globalThis, "pdfjsWorker", await import("pdfjs-dist/legacy/build/pdf.worker.mjs"));
  }
}

async function pageTexts(document: PDFDocumentProxy): Promise<string[]> {
  const pages: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const content = await page.getTextContent();
    const pieces: TextPiece[] = [];
    for (const item of content.items) {
      if ("str" in item) {
        const transform: readonly unknown[] = item.transform;
        pieces.push({
          text: item.str,
          endsLine: item.hasEOL,
          x: numberAt(transform, 4),
          y: numberAt(transform, 5),
          width: item.width,
          height: item.height,
        });
      }
    }
    pages.push(joinPieces(pieces));
    page.cleanup();
  }
  return pages;
}

export interface PdfMetadata {
  readonly titles: readonly string[];
  readonly makers: readonly string[];
}

const noMetadata: PdfMetadata = { titles: [], makers: [] };

function filledTexts(values: readonly unknown[]): string[] {
  return values.filter((value): value is string => typeof value === "string" && value.trim() !== "");
}

function xmpField(metadata: unknown, name: string): unknown {
  if (typeof metadata !== "object" || metadata === null) {
    return undefined;
  }
  const get: unknown = Reflect.get(metadata, "get");
  return typeof get === "function" ? Reflect.apply(get, metadata, [name]) : undefined;
}

async function documentMetadata(document: PDFDocumentProxy): Promise<PdfMetadata> {
  try {
    const { info, metadata } = await document.getMetadata();
    const field = (name: string): unknown => Reflect.get(info, name);
    return {
      titles: [...new Set(filledTexts([xmpField(metadata, "dc:title"), field("Title")]))],
      makers: filledTexts([field("Producer"), field("Creator")]),
    };
  } catch {
    return noMetadata;
  }
}

function readFailure(error: unknown): PdfPagesError {
  return error instanceof PasswordException ? { kind: "password" } : { kind: "unreadable", message: describe(error) };
}

async function readPdf<T>(bytes: Uint8Array, limit: number, read: (document: PDFDocumentProxy) => Promise<T>): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: PdfPagesError }> {
  await loadWorkerOnThisThread();
  const task = getDocument(pdfDocumentOptions(bytes));
  try {
    const document = await task.promise;
    if (document.numPages > limit) {
      return { ok: false, error: { kind: "too-many-pages", pages: document.numPages, limit } };
    }
    return { ok: true, value: await read(document) };
  } catch (error) {
    return { ok: false, error: readFailure(error) };
  } finally {
    await task.destroy();
  }
}

export async function extractPdfPages(bytes: Uint8Array, limit = maxPdfPages): Promise<PdfPagesResult> {
  const result = await readPdf(bytes, limit, pageTexts);
  return result.ok ? { ok: true, pages: result.value } : result;
}

export type PdfPagesAndMetadataResult =
  | { readonly ok: true; readonly pages: string[]; readonly metadata: PdfMetadata }
  | { readonly ok: false; readonly error: PdfPagesError };

export async function extractPdfPagesAndMetadata(bytes: Uint8Array, limit = maxPdfPages): Promise<PdfPagesAndMetadataResult> {
  const result = await readPdf(bytes, limit, async (document) => ({ pages: await pageTexts(document), metadata: await documentMetadata(document) }));
  return result.ok ? { ok: true, ...result.value } : result;
}

export type PdfPageCount = { readonly ok: true; readonly pages: number | undefined } | { readonly ok: false; readonly message: string };

export async function countPdfPages(bytes: Uint8Array): Promise<PdfPageCount> {
  await loadWorkerOnThisThread();
  const task = getDocument(pdfDocumentOptions(bytes));
  try {
    const document = await task.promise;
    return { ok: true, pages: document.numPages };
  } catch (error) {
    if (error instanceof PasswordException) {
      return { ok: true, pages: undefined };
    }
    return { ok: false, message: describe(error) };
  } finally {
    await task.destroy();
  }
}

export class PdfPagesFailure extends Error {
  readonly reason: PdfPagesError;

  constructor(reason: PdfPagesError) {
    super(reason.kind === "unreadable" ? `Could not read the PDF: ${reason.message}` : `Could not read the PDF: ${reason.kind}`);
    this.name = "PdfPagesFailure";
    this.reason = reason;
  }
}

export async function extractPageTexts(bytes: Uint8Array): Promise<string[]> {
  const result = await extractPdfPages(bytes);
  if (!result.ok) {
    throw new PdfPagesFailure(result.error);
  }
  return result.pages;
}
