export interface PdfTitleHints {
  readonly titles: readonly string[];
  readonly makers: readonly string[];
}

export type PdfTitleReader = (bytes: Uint8Array) => Promise<PdfTitleHints>;

const maxTitleLength = 300;
const placeholder = /^(?:untitled|no[\s_-]*title|title|document|unknown|none|null|未命名|無標題|无标题)(?:[\s_-]*(?:document|\d+))?$/iu;
const fileEnding = /\.(?:pdf|docx?|odt|rtf|tex|dvi|ps|eps|indd|pages|txt|html?|pptx?|xlsx?|md|qxd|wpd)$/iu;
const officeExport = /^microsoft\s+(?:word|powerpoint|excel)\s+-\s/iu;
const templateTitles: readonly RegExp[] = [
  /\(\s*use\s+style\s*:/iu,
  /^untitled(?:[\s_-]*(?:document|presentation|spreadsheet|drawing|form))?(?:[\s_-]*\d+)?$/iu,
  /^(?:(?:paper|article|manuscript|chapter|document|report|thesis|your)\s+)?title(?:\s+(?:here|of\s+(?:the\s+|your\s+)?(?:paper|article|manuscript|chapter|document)))?$/iu,
  /^(?:insert|enter|type|add)\s+(?:your\s+|the\s+)?(?:paper\s+|article\s+|document\s+)?title(?:\s+here)?$/iu,
  /^(?:microsoft\s+)?power\s*point(?:[\s-]*(?:presentation|präsentation|présentation|presentación|presentazione|簡報|演示文稿))?\s*\d*$/iu,
  /^(?:slide|slides|folie|diapositive|diapositiva|layout|page|sheet|book|presentation|präsentation|draft|manuscript|template|poster|abstract|簡報|投影片|演示文稿|幻灯片)[\s_-]*\d*$/iu,
  /^(?:(?:paper|article|manuscript|word|latex|ieee|acm|elsevier|springer|journal|conference|thesis|poster)\s+)+template$/iu,
  /^preparation\s+of\s+papers\s+for\b/iu,
  /^author\s+guidelines?\s+for\b/iu,
  /\bformatting\s+instructions\b/iu,
  /^instructions?\s+for\s+(?:the\s+)?(?:authors?|preparation|preparing|contributors)\b/iu,
  /^the\s+name\s+of\s+the\s+title\s+is\s+hope$/iu,
  /^(?:新增|新建)\s*microsoft/iu,
];
const replacementCharacter = /\uFFFD/u;
const c1Control = /[\u0080-\u009F]/u;
const latin1Mojibake = /[ÂÃ][\u00A0-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]|â€|ï»¿/u;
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

function isGarbled(text: string): boolean {
  return replacementCharacter.test(text) || c1Control.test(text) || latin1Mojibake.test(text);
}

function isTemplateTitle(title: string): boolean {
  return templateTitles.some((template) => template.test(title));
}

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
    !isTemplateTitle(title) &&
    !looksLikeFileName(title, fileName) &&
    !isMakerName(title, hints.makers)
  );
}

export function titleFromPdfMetadata(hints: PdfTitleHints, fileName: string): string | undefined {
  return hints.titles
    .filter((title) => !isGarbled(title))
    .map(tidy)
    .find((title) => looksLikeTitle(title, hints, fileName));
}
