import type { TextQuote } from "@kowhai/core";

export type { TextQuote };

export const quoteContextLength = 32;

const whitespace = /\s+/gu;

export function collapseWhitespace(text: string): string {
  return text.replace(whitespace, " ").trim();
}

function compact(text: string): string {
  return text.replace(whitespace, "");
}

interface Located {
  readonly start: number;
  readonly end: number;
}

function locate(exact: string, page: string): Located | undefined {
  const direct = page.indexOf(exact);
  if (direct >= 0) {
    return { start: direct, end: direct + exact.length };
  }
  const needle = compact(exact);
  if (needle.length === 0) {
    return undefined;
  }
  const kept: number[] = [];
  let squeezed = "";
  for (let index = 0; index < page.length; index += 1) {
    const char = page.charAt(index);
    if (char !== " ") {
      kept.push(index);
      squeezed += char;
    }
  }
  const at = squeezed.indexOf(needle);
  if (at < 0) {
    return undefined;
  }
  const start = kept[at];
  const last = kept[at + needle.length - 1];
  return start === undefined || last === undefined ? undefined : { start, end: last + 1 };
}

export function quoteFor(text: string, pageText: string | undefined): TextQuote | undefined {
  const exact = collapseWhitespace(text);
  if (exact.length === 0) {
    return undefined;
  }
  if (pageText === undefined) {
    return { exact, prefix: "", suffix: "" };
  }
  const page = collapseWhitespace(pageText);
  const found = locate(exact, page);
  if (found === undefined) {
    return { exact, prefix: "", suffix: "" };
  }
  return {
    exact,
    prefix: page.slice(Math.max(0, found.start - quoteContextLength), found.start),
    suffix: page.slice(found.end, found.end + quoteContextLength),
  };
}

export function quoteMatches(quote: TextQuote, pageText: string): boolean {
  const needle = compact(quote.exact);
  return needle.length > 0 && compact(pageText).includes(needle);
}
