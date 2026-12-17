export type QuoteCheck =
  | { readonly kind: "matched"; readonly page: number; readonly start: number; readonly end: number }
  | { readonly kind: "other-page"; readonly claimedPage: number; readonly page: number; readonly start: number; readonly end: number }
  | { readonly kind: "not-found"; readonly claimedPage: number }
  | { readonly kind: "too-short"; readonly claimedPage: number };

export const minQuoteLength = 12;
const minPartLength = 4;

interface Normalized {
  readonly text: string;
  readonly origin: readonly number[];
}

const dropped = /[\s\u00AD\u200B-\u200D\u2060\uFEFF\-\u2010-\u2015\u2212]/u;
const singleQuotes = /[\u2018\u2019\u201A\u201B\u2032`]/u;
const doubleQuotes = /[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB]/u;
const ellipsis = /(?:\[\s*)?(?:\.\s*\.\s*\.|\u2026)(?:\s*\])?/u;
const edgeQuotes = /^[\s"'\u2018\u2019\u201C\u201D\u00AB\u00BB]+|[\s"'\u2018\u2019\u201C\u201D\u00AB\u00BB]+$/gu;

export function normalizeForQuote(text: string): Normalized {
  let out = "";
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    for (const piece of char.normalize("NFKC").toLowerCase()) {
      if (dropped.test(piece)) {
        continue;
      }
      const mapped = singleQuotes.test(piece) ? "'" : doubleQuotes.test(piece) ? "\"" : piece;
      out += mapped;
      for (let unit = 0; unit < mapped.length; unit += 1) {
        origin.push(index);
      }
    }
    index += char.length;
  }
  return { text: out, origin };
}

function quoteParts(quote: string): string[] | undefined {
  const parts = quote
    .replace(edgeQuotes, "")
    .split(ellipsis)
    .map((part) => normalizeForQuote(part).text)
    .filter((part) => part !== "");
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  if (parts.length === 0 || total < minQuoteLength || parts.some((part) => part.length < minPartLength)) {
    return undefined;
  }
  return parts;
}

function findParts(page: Normalized, sourceLength: number, parts: readonly string[]): { start: number; end: number } | undefined {
  let from = 0;
  let first = -1;
  let last = -1;
  for (const part of parts) {
    const at = page.text.indexOf(part, from);
    if (at === -1) {
      return undefined;
    }
    if (first === -1) {
      first = at;
    }
    last = at + part.length - 1;
    from = at + part.length;
  }
  const start = page.origin[first];
  const lastOrigin = page.origin[last];
  if (start === undefined || lastOrigin === undefined) {
    return undefined;
  }
  return { start, end: Math.min(sourceLength, lastOrigin + 1) };
}

function searchOrder(claimedPage: number, pageCount: number): number[] {
  return Array.from({ length: pageCount }, (_, index) => index + 1)
    .filter((page) => page !== claimedPage)
    .sort((a, b) => Math.abs(a - claimedPage) - Math.abs(b - claimedPage) || a - b);
}

export function checkQuote(quote: string, claimedPage: number, pages: readonly string[]): QuoteCheck {
  const parts = quoteParts(quote);
  if (parts === undefined) {
    return { kind: "too-short", claimedPage };
  }
  const normalized = new Map<number, Normalized>();
  const find = (page: number): { start: number; end: number } | undefined => {
    const source = pages[page - 1];
    if (source === undefined) {
      return undefined;
    }
    let text = normalized.get(page);
    if (text === undefined) {
      text = normalizeForQuote(source);
      normalized.set(page, text);
    }
    return findParts(text, source.length, parts);
  };
  const onClaimed = find(claimedPage);
  if (onClaimed !== undefined) {
    return { kind: "matched", page: claimedPage, ...onClaimed };
  }
  for (const page of searchOrder(claimedPage, pages.length)) {
    const found = find(page);
    if (found !== undefined) {
      return { kind: "other-page", claimedPage, page, ...found };
    }
  }
  return { kind: "not-found", claimedPage };
}
