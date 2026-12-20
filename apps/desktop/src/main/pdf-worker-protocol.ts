export type PdfTask = "pages" | "count";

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
  | { readonly kind: "too-large"; readonly bytes: number; readonly limit: number };

export type PdfParseError =
  | PdfWorkerError
  | { readonly kind: "timed-out"; readonly seconds: number }
  | { readonly kind: "out-of-memory"; readonly megabytes: number }
  | { readonly kind: "crashed"; readonly message: string };

export type PdfWorkerAnswer =
  | { readonly task: "pages"; readonly ok: true; readonly pages: readonly string[] }
  | { readonly task: "count"; readonly ok: true; readonly pages: number | undefined }
  | { readonly ok: false; readonly error: PdfWorkerError };

export interface PdfWorkerReply {
  readonly id: number;
  readonly answer: PdfWorkerAnswer;
}

export const maxPdfBytes = 200 * 1024 * 1024;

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
