export type PdfTask = "pages" | "count" | "metadata";

export interface PdfTitleMetadata {
  readonly titles: readonly string[];
  readonly makers: readonly string[];
}

export interface PdfWorkerRequest {
  readonly id: number;
  readonly task: PdfTask;
  readonly bytes: Uint8Array;
}

export type PdfWorkerError =
  | { readonly kind: "password" }
  | { readonly kind: "too-many-pages"; readonly pages: number; readonly limit: number }
  | { readonly kind: "unreadable"; readonly message: string }
  | { readonly kind: "not-a-pdf" }
  | { readonly kind: "too-large"; readonly bytes: number; readonly limit: number }
  | { readonly kind: "too-much-text"; readonly characters: number; readonly limit: number };

export type PdfParseError =
  | PdfWorkerError
  | { readonly kind: "timed-out"; readonly seconds: number }
  | { readonly kind: "out-of-memory"; readonly megabytes: number }
  | { readonly kind: "crashed"; readonly message: string };

export type PdfWorkerAnswer =
  | { readonly task: "pages"; readonly ok: true; readonly pages: readonly string[] }
  | { readonly task: "count"; readonly ok: true; readonly pages: number | undefined }
  | { readonly task: "metadata"; readonly ok: true; readonly pages: readonly string[]; readonly metadata: PdfTitleMetadata }
  | { readonly ok: false; readonly error: PdfWorkerError };

export interface PdfWorkerReply {
  readonly id: number;
  readonly answer: PdfWorkerAnswer;
}

export const maxPdfBytes = 200 * 1024 * 1024;
export const maxPageCharacters = 1_000_000;
export const maxTextCharacters = 50_000_000;
export const maxMessageCharacters = 1000;
export const maxReplyPages = 2000;
export const maxMetadataTexts = 4;
export const maxMetadataCharacters = 1000;

const headerWindow = 1024;
const header = [0x25, 0x50, 0x44, 0x46];

export function hasPdfHeader(bytes: Uint8Array): boolean {
  const last = Math.min(bytes.byteLength, headerWindow) - header.length;
  for (let start = 0; start <= last; start += 1) {
    if (header.every((byte, offset) => bytes[start + offset] === byte)) {
      return true;
    }
  }
  return false;
}

export function screenPdfBytes(bytes: Uint8Array, limit = maxPdfBytes): PdfWorkerError | undefined {
  if (bytes.byteLength > limit) {
    return { kind: "too-large", bytes: bytes.byteLength, limit };
  }
  if (!hasPdfHeader(bytes)) {
    return { kind: "not-a-pdf" };
  }
  return undefined;
}

export function tooMuchText(pages: readonly string[]): PdfWorkerError | undefined {
  let characters = 0;
  for (const page of pages) {
    if (page.length > maxPageCharacters) {
      return { kind: "too-much-text", characters: page.length, limit: maxPageCharacters };
    }
    characters += page.length;
  }
  return characters > maxTextCharacters ? { kind: "too-much-text", characters, limit: maxTextCharacters } : undefined;
}

export function boundedMetadata(metadata: PdfTitleMetadata): PdfTitleMetadata {
  const bound = (texts: readonly string[]): string[] => texts.slice(0, maxMetadataTexts).map((text) => text.slice(0, maxMetadataCharacters));
  return { titles: bound(metadata.titles), makers: bound(metadata.makers) };
}

export function shortMessage(message: string): string {
  return message.slice(0, maxMessageCharacters);
}
