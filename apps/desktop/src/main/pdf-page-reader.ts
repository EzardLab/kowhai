import { countPdfPages, extractPdfPages, readPdfMetadata, type PdfMetadata, type PdfPagesError } from "@kowhai/agent-runner";

function explain(error: PdfPagesError): string {
  switch (error.kind) {
    case "password":
      return "它有密碼保護";
    case "too-many-pages":
      return `它有 ${String(error.pages)} 頁，超過 ${String(error.limit)} 頁的上限`;
    case "unreadable":
      return error.message;
  }
}

export async function readPdfPages(bytes: Uint8Array): Promise<readonly string[]> {
  const result = await extractPdfPages(bytes);
  if (!result.ok) {
    throw new Error(explain(result.error));
  }
  return result.pages;
}

export async function readPdfPageCount(bytes: Uint8Array): Promise<number | undefined> {
  const result = await countPdfPages(bytes);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.pages;
}

const noHints: PdfMetadata = { titles: [], makers: [] };

export async function readPdfTitleHints(bytes: Uint8Array): Promise<PdfMetadata> {
  const result = await readPdfMetadata(bytes);
  return result.ok ? result.metadata : noHints;
}
