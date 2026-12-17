export function splitPdfText(text: string): string[] {
  const pages = text.replaceAll("\r\n", "\n").split("\f");
  while (pages.length > 0 && (pages.at(-1) ?? "").trim() === "") {
    pages.pop();
  }
  return pages;
}
