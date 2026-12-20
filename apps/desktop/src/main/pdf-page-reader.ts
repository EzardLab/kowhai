import type { PdfPagesAndMetadata, PdfParseResult } from "./pdf-parse-client";
import type { PdfParseError, PdfTitleMetadata } from "./pdf-worker-protocol";

export interface PdfParser {
  pages(bytes: Uint8Array): Promise<PdfParseResult<readonly string[]>>;
  count(bytes: Uint8Array): Promise<PdfParseResult<number | undefined>>;
  pagesAndMetadata(bytes: Uint8Array): Promise<PdfParseResult<PdfPagesAndMetadata>>;
}

export interface PdfPageReader {
  readonly readPages: (bytes: Uint8Array) => Promise<readonly string[]>;
  readonly readPageCount: (bytes: Uint8Array) => Promise<number | undefined>;
}

function megabytes(bytes: number): string {
  return String(Math.ceil(bytes / 1024 / 1024));
}

export function explainPdfError(error: PdfParseError): string {
  switch (error.kind) {
    case "password":
      return "它有密碼保護";
    case "too-many-pages":
      return `它有 ${String(error.pages)} 頁，超過 ${String(error.limit)} 頁的上限`;
    case "unreadable":
      return error.message;
    case "not-a-pdf":
      return "它不是 PDF 檔";
    case "too-large":
      return `它有 ${megabytes(error.bytes)} MB，超過 ${megabytes(error.limit)} MB 的上限`;
    case "too-much-text":
      return `它的文字有 ${String(error.characters)} 字，超過 ${String(error.limit)} 字的上限`;
    case "timed-out":
      return `讀了 ${String(error.seconds)} 秒還沒讀完，已停止`;
    case "out-of-memory":
      return `讀取時用掉超過 ${String(error.megabytes)} MB 記憶體，已停止`;
    case "crashed":
      return `讀取 PDF 的程序停了：${error.message}`;
  }
}

export class PdfReadFailure extends Error {
  readonly reason: PdfParseError;

  constructor(reason: PdfParseError) {
    super(explainPdfError(reason));
    this.name = "PdfReadFailure";
    this.reason = reason;
  }
}

export function pdfPageReader(parser: PdfParser): PdfPageReader {
  return {
    readPages: async (bytes) => {
      const result = await parser.pages(bytes);
      if (!result.ok) {
        throw new PdfReadFailure(result.error);
      }
      return result.value;
    },
    readPageCount: async (bytes) => {
      const result = await parser.count(bytes);
      if (!result.ok) {
        throw new PdfReadFailure(result.error);
      }
      return result.value;
    },
  };
}

export interface PdfImportReader {
  readonly readPages: (bytes: Uint8Array) => Promise<readonly string[]>;
  readonly readTitleHints: (bytes: Uint8Array) => Promise<PdfTitleMetadata>;
}

const noHints: PdfTitleMetadata = { titles: [], makers: [] };

export function pdfImportReader(parser: PdfParser): PdfImportReader {
  const hintsRead = new WeakMap<Uint8Array, PdfTitleMetadata>();
  return {
    readPages: async (bytes) => {
      const result = await parser.pagesAndMetadata(bytes);
      if (!result.ok) {
        throw new PdfReadFailure(result.error);
      }
      hintsRead.set(bytes, result.value.metadata);
      return result.value.pages;
    },
    readTitleHints: async (bytes) => {
      const known = hintsRead.get(bytes);
      if (known !== undefined) {
        return known;
      }
      const result = await parser.pagesAndMetadata(bytes);
      return result.ok ? result.value.metadata : noHints;
    },
  };
}
