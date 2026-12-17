import type { LaidOutText, PageLayout } from "../anchor";

interface TextItem {
  readonly str?: unknown;
  readonly hasEOL?: unknown;
  readonly transform?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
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

export async function readPageCount(frame: HTMLIFrameElement, timeoutMs = 30_000): Promise<number | undefined> {
  return (await waitForPdfDocument(frame, timeoutMs))?.numPages;
}

const finite = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

function laidOut(item: TextItem): LaidOutText {
  const str = typeof item.str === "string" ? item.str : "";
  const transform = Array.isArray(item.transform) ? (item.transform as readonly unknown[]) : [];
  const fontHeight = Math.hypot(finite(transform[2]) ?? 0, finite(transform[3]) ?? 0);
  const height = finite(item.height) ?? 0;
  return {
    str,
    hasEOL: item.hasEOL === true,
    x: finite(transform[4]) ?? 0,
    y: finite(transform[5]) ?? 0,
    width: finite(item.width) ?? 0,
    height: height > 0 ? height : fontHeight,
  };
}

export async function readPageLayout(frame: HTMLIFrameElement, pageIndex: number, timeoutMs = 30_000): Promise<PageLayout | undefined> {
  const pdf = await waitForPdfDocument(frame, timeoutMs);
  if (pdf === undefined || pageIndex < 0 || pageIndex >= pdf.numPages) {
    return undefined;
  }
  const page = await pdf.getPage(pageIndex + 1);
  const content = await page.getTextContent();
  return { items: content.items.map(laidOut) };
}
