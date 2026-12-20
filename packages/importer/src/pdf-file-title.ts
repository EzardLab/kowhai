import type { ImportedPaper } from "./csl";

export const untitledPdf = "未命名的 PDF";

const pdfEnding = /\.pdf$/iu;

export function titleFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/u).pop() ?? "";
  const title = base.replace(pdfEnding, "").replaceAll("_", " ").replace(/\s+/gu, " ").trim();
  return title === "" ? untitledPdf : title;
}

export function paperFromFileName(fileName: string): ImportedPaper {
  return { csl: { type: "article", title: titleFromFileName(fileName) } };
}
