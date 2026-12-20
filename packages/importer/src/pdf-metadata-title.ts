export interface PdfTitleHints {
  readonly titles: readonly string[];
  readonly makers: readonly string[];
}

export type PdfTitleReader = (bytes: Uint8Array) => Promise<PdfTitleHints>;

const maxTitleLength = 300;
const placeholder = /^(?:untitled|no[\s_-]*title|title|document|unknown|none|null|未命名|無標題|无标题)(?:[\s_-]*(?:document|\d+))?$/iu;
const fileEnding = /\.(?:pdf|docx?|odt|rtf|tex|dvi|ps|eps|indd|pages|txt|html?|pptx?|xlsx?|md|qxd|wpd)$/iu;
const officeExport = /^microsoft\s+(?:word|powerpoint|excel)\s+-\s/iu;
const path = /\\|^\/|^[a-z]:\//iu;
const knownTools = new Set([
  "acrobat",
  "acrobatdistiller",
  "adobeacrobat",
  "adobeacrobatdistiller",
  "adobeindesign",
  "distiller",
  "ghostscript",
  "googledocs",
  "indesign",
  "latex",
  "libreoffice",
  "luatex",
  "microsoftword",
  "openoffice",
  "overleaf",
  "pdflatex",
  "pdftex",
  "quartzpdfcontext",
  "tex",
  "word",
  "xetex",
]);

function tidy(text: string): string {
  return text.replace(/\p{Cc}+/gu, " ").replace(/\s+/gu, " ").trim();
}

function lettersAndDigits(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function lettersOnly(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}]/gu, "");
}

function fileBase(fileName: string): string {
  return (fileName.split(/[\\/]/u).pop() ?? "").replace(/\.pdf$/iu, "");
}

function looksLikeFileName(title: string, fileName: string): boolean {
  if (fileEnding.test(title) || officeExport.test(title) || path.test(title)) {
    return true;
  }
  if (!/\s/u.test(title) && title.includes("_")) {
    return true;
  }
  return lettersAndDigits(title) === lettersAndDigits(fileBase(fileName));
}

function isMakerName(title: string, makers: readonly string[]): boolean {
  const key = lettersOnly(title);
  if (knownTools.has(key)) {
    return true;
  }
  return makers.some((maker) => {
    const makerKey = lettersOnly(maker);
    return makerKey !== "" && (makerKey === key || (key.length >= 3 && makerKey.startsWith(key)));
  });
}

function looksLikeTitle(title: string, hints: PdfTitleHints, fileName: string): boolean {
  return (
    title !== "" &&
    title.length <= maxTitleLength &&
    /\p{L}/u.test(title) &&
    !placeholder.test(title) &&
    !looksLikeFileName(title, fileName) &&
    !isMakerName(title, hints.makers)
  );
}

export function titleFromPdfMetadata(hints: PdfTitleHints, fileName: string): string | undefined {
  return hints.titles.map(tidy).find((title) => looksLikeTitle(title, hints, fileName));
}
