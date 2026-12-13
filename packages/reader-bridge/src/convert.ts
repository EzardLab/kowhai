import type { Annotation, AnnotationChange as CoreAnnotationChange, NewAnnotation } from "@kowhai/core";
import { z } from "zod";
import type { ReaderAnnotation } from "./annotation";
import { quoteFor } from "./quote";

export const keptKinds = ["highlight", "underline", "note"] as const satisfies readonly Annotation["kind"][];

export type KeptKind = Annotation["kind"];

export type Rect = Annotation["rects"][number];

export type AnnotationDraft = Omit<NewAnnotation, "paperId" | "visibility" | "comment"> & { readonly comment: string };

export type StoredAnnotation = Pick<Annotation, "id" | "kind" | "page" | "rects" | "quote" | "color" | "comment" | "authorId" | "createdAt" | "updatedAt">;

export type PlacedAnnotation = Pick<Annotation, "kind" | "page" | "rects" | "quote" | "color" | "comment">;

export type AnnotationChange = Pick<CoreAnnotationChange, "kind" | "color" | "comment">;

export type DraftResult =
  | { readonly ok: true; readonly draft: AnnotationDraft }
  | { readonly ok: false; readonly reason: "unsupported-kind" | "no-position" | "bad-color"; readonly message: string };

const rectsSchema = z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).min(1);

const shortHex = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/u;
const longHex = /^#[0-9a-f]{6}$/u;

export function normalizeColor(color: string): string | undefined {
  const lower = color.trim().toLowerCase();
  if (longHex.test(lower)) {
    return lower;
  }
  const short = shortHex.exec(lower);
  if (short === null) {
    return undefined;
  }
  return `#${short.slice(1, 4).map((digit) => digit + digit).join("")}`;
}

function isKeptKind(type: string): type is KeptKind {
  return keptKinds.some((kind) => kind === type);
}

export function readerToDraft(annotation: ReaderAnnotation, pageText: string | undefined): DraftResult {
  if (!isKeptKind(annotation.type)) {
    return { ok: false, reason: "unsupported-kind", message: `Kowhai keeps highlights, underlines and notes; ${annotation.type} annotations are not kept yet` };
  }
  const rects = rectsSchema.safeParse(annotation.position["rects"]);
  if (!rects.success) {
    return { ok: false, reason: "no-position", message: `Annotation ${annotation.id} has no rectangles on the page` };
  }
  const color = normalizeColor(annotation.color);
  if (color === undefined) {
    return { ok: false, reason: "bad-color", message: `Annotation ${annotation.id} has an unreadable colour ${annotation.color}` };
  }
  const quote = annotation.type === "note" ? undefined : quoteFor(annotation.text ?? "", pageText);
  const base = { kind: annotation.type, page: annotation.position.pageIndex, rects: rects.data, color, comment: annotation.comment };
  return { ok: true, draft: quote === undefined ? base : { ...base, quote } };
}

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

export function sortIndexFor(page: number, rects: readonly Rect[]): string {
  const top = Math.max(0, ...rects.map((rect) => Math.max(rect[1], rect[3])));
  const fromTop = Math.min(99_999, Math.max(0, 99_999 - Math.round(top)));
  return `${pad(Math.min(page, 99_999), 5)}|${pad(0, 6)}|${pad(fromTop, 5)}`;
}

export interface ReaderAnnotationInput {
  readonly id: string;
  readonly type: KeptKind;
  readonly color: string;
  readonly sortIndex: string;
  readonly pageLabel: string;
  readonly position: { readonly pageIndex: number; readonly rects: readonly Rect[] };
  readonly text: string;
  readonly comment: string;
  readonly tags: readonly [];
  readonly dateCreated: string;
  readonly dateModified: string;
  readonly authorName: string;
}

export function storedToReader(annotation: StoredAnnotation, authorName: string): ReaderAnnotationInput {
  return {
    id: annotation.id,
    type: annotation.kind,
    color: annotation.color,
    sortIndex: sortIndexFor(annotation.page, annotation.rects),
    pageLabel: String(annotation.page + 1),
    position: { pageIndex: annotation.page, rects: annotation.rects },
    text: annotation.quote?.exact ?? "",
    comment: annotation.comment,
    tags: [],
    dateCreated: annotation.createdAt,
    dateModified: annotation.updatedAt,
    authorName,
  };
}

function sameRects(a: readonly Rect[], b: readonly Rect[]): boolean {
  return a.length === b.length && a.every((rect, index) => rect.every((value, side) => value === b[index]?.[side]));
}

export function movedOnPage(stored: PlacedAnnotation, draft: PlacedAnnotation): boolean {
  return stored.page !== draft.page || !sameRects(stored.rects, draft.rects) || stored.quote?.exact !== draft.quote?.exact;
}

export function changeBetween(stored: PlacedAnnotation, draft: PlacedAnnotation): AnnotationChange {
  return {
    ...(stored.kind === draft.kind ? {} : { kind: draft.kind }),
    ...(stored.color === draft.color ? {} : { color: draft.color }),
    ...(stored.comment === draft.comment ? {} : { comment: draft.comment }),
  };
}
