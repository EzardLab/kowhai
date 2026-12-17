import type { Rect } from "./convert";
import { quoteFor, type TextQuote } from "./quote";

export interface LaidOutText {
  readonly str: string;
  readonly hasEOL: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PageLayout {
  readonly items: readonly LaidOutText[];
}

export interface Anchor {
  readonly page: number;
  readonly rects: readonly Rect[];
  readonly quote: TextQuote;
}

interface Span {
  readonly start: number;
  readonly end: number;
}

const space = /\s/u;

export function layoutText(layout: PageLayout): string {
  return layout.items.map((item) => item.str + (item.hasEOL ? "\n" : "")).join("");
}

function squeeze(text: string): { readonly squeezed: string; readonly kept: readonly number[] } {
  const kept: number[] = [];
  let squeezed = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (!space.test(char)) {
      kept.push(index);
      squeezed += char;
    }
  }
  return { squeezed, kept };
}

const compact = (text: string) => squeeze(text).squeezed;

function commonSuffix(a: string, b: string): number {
  let count = 0;
  while (count < a.length && count < b.length && a.charAt(a.length - 1 - count) === b.charAt(b.length - 1 - count)) {
    count += 1;
  }
  return count;
}

function commonPrefix(a: string, b: string): number {
  let count = 0;
  while (count < a.length && count < b.length && a.charAt(count) === b.charAt(count)) {
    count += 1;
  }
  return count;
}

export function findQuote(quote: TextQuote, text: string): Span | undefined {
  const needle = compact(quote.exact);
  if (needle.length === 0) {
    return undefined;
  }
  const { squeezed, kept } = squeeze(text);
  const prefix = compact(quote.prefix);
  const suffix = compact(quote.suffix);
  let best: { readonly span: Span; readonly score: number } | undefined;
  for (let at = squeezed.indexOf(needle); at >= 0; at = squeezed.indexOf(needle, at + 1)) {
    const start = kept[at];
    const last = kept[at + needle.length - 1];
    if (start === undefined || last === undefined) {
      continue;
    }
    const score = commonSuffix(squeezed.slice(0, at), prefix) + commonPrefix(squeezed.slice(at + needle.length), suffix);
    if (best === undefined || score > best.score) {
      best = { span: { start, end: last + 1 }, score };
    }
  }
  return best?.span;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

const descent = 0.207;
const ascent = 0.718;

export function rectsForSpan(layout: PageLayout, span: Span): Rect[] {
  const rects: Rect[] = [];
  let offset = 0;
  for (const item of layout.items) {
    const from = Math.max(span.start, offset);
    const to = Math.min(span.end, offset + item.str.length);
    if (from < to && item.str.length > 0) {
      const perChar = item.width / item.str.length;
      const rect: Rect = [round(item.x + perChar * (from - offset)), round(item.y - item.height * descent), round(item.x + perChar * (to - offset)), round(item.y + item.height * ascent)];
      const previous = rects.at(-1);
      if (previous !== undefined && Math.abs(previous[1] - rect[1]) < 0.5 && Math.abs(previous[3] - rect[3]) < 0.5 && rect[0] <= previous[2] + 2) {
        rects[rects.length - 1] = [previous[0], previous[1], Math.max(previous[2], rect[2]), previous[3]];
      } else {
        rects.push(rect);
      }
    }
    offset += item.str.length + (item.hasEOL ? 1 : 0);
  }
  return rects;
}

export function pagesNearest(page: number, pageCount: number): number[] {
  const order: number[] = page >= 0 && page < pageCount ? [page] : [];
  for (let distance = 1; distance < pageCount + Math.abs(page); distance += 1) {
    for (const each of [page + distance, page - distance]) {
      if (each >= 0 && each < pageCount) {
        order.push(each);
      }
    }
  }
  return order;
}

export async function anchorQuote(
  quote: TextQuote,
  page: number,
  pageCount: number,
  layoutOf: (page: number) => Promise<PageLayout | undefined>,
): Promise<Anchor | undefined> {
  for (const each of pagesNearest(page, pageCount)) {
    const layout = await layoutOf(each);
    if (layout === undefined) {
      continue;
    }
    const text = layoutText(layout);
    const span = findQuote(quote, text);
    if (span === undefined) {
      continue;
    }
    const rects = rectsForSpan(layout, span);
    const fresh = quoteFor(text.slice(span.start, span.end), text);
    if (rects.length > 0 && fresh !== undefined) {
      return { page: each, rects, quote: fresh };
    }
  }
  return undefined;
}
