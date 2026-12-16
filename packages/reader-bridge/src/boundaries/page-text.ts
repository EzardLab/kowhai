interface TextItem {
  readonly str?: unknown;
  readonly hasEOL?: unknown;
}

interface PdfPage {
  readonly getTextContent: () => Promise<{ readonly items: readonly TextItem[] }>;
}

interface PdfDocument {
  readonly numPages: number;
  readonly getPage: (pageNumber: number) => Promise<PdfPage>;
}

function pdfDocumentIn(frame: HTMLIFrameElement): PdfDocument | undefined {
  const frames = frame.contentDocument?.querySelectorAll("iframe") ?? [];
  for (const inner of frames) {
    const app = (inner.contentWindow as { PDFViewerApplication?: { pdfDocument?: unknown } } | null)?.PDFViewerApplication;
    const pdf = app?.pdfDocument as Partial<PdfDocument> | null | undefined;
    if (pdf !== null && pdf !== undefined && typeof pdf.getPage === "function" && typeof pdf.numPages === "number") {
      return pdf as PdfDocument;
    }
  }
  return undefined;
}

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export async function waitForPdfDocument(frame: HTMLIFrameElement, timeoutMs: number): Promise<PdfDocument | undefined> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const pdf = pdfDocumentIn(frame);
    if (pdf !== undefined || performance.now() >= deadline) {
      return pdf;
    }
    await pause(100);
  }
}

export async function readPageText(frame: HTMLIFrameElement, pageIndex: number, timeoutMs = 30_000): Promise<string | undefined> {
  const pdf = await waitForPdfDocument(frame, timeoutMs);
  if (pdf === undefined) {
    return undefined;
  }
  if (pageIndex >= pdf.numPages) {
    return "";
  }
  const page = await pdf.getPage(pageIndex + 1);
  const content = await page.getTextContent();
  return content.items
    .map((item) => (typeof item.str === "string" ? item.str : "") + (item.hasEOL === true ? "\n" : ""))
    .join("");
}
