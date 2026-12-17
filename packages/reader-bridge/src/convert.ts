import type { Annotation, AnnotationChange as CoreAnnotationChange, NewAnnotation } from "@kowhai/core";
import { z } from "zod";
import type { ReaderAnnotation } from "./annotation";
import { quoteFor } from "./quote";

export const keptKinds = ["highlight", "underline", "note", "text", "image", "ink"] as const satisfies readonly Annotation["kind"][];

const quotedKinds: readonly KeptKind[] = ["highlight", "underline"];

export type KeptKind = Annotation["kind"];

export type Rect = Annotation["rects"][number];

export type AnnotationDraft = Omit<NewAnnotation, "paperId" | "visibility" | "comment"> & { readonly comment: string };

export type StoredAnnotation = Pick<
  Annotation,
  "id" | "kind" | "page" | "rects" | "quote" | "fontSize" | "rotation" | "ink" | "color" | "comment" | "authorId" | "createdAt" | "updatedAt"
>;

export type PlacedAnnotation = Pick<Annotation, "kind" | "page" | "rects" | "quote" | "fontSize" | "rotation" | "ink" | "color" | "comment">;

export type Ink = NonNullable<Annotation["ink"]>;

export type AnnotationChange = Pick<CoreAnnotationChange, "kind" | "color" | "comment">;

export type DraftResult =
  | { readonly ok: true; readonly draft: AnnotationDraft }
  | { readonly ok: false; readonly reason: "no-position" | "bad-color"; readonly message: string };

const rectsSchema = z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).min(1);

const inkPositionSchema = z.object({
  width: z.number().positive(),
  paths: z
    .array(
      z
        .array(z.number())
        .min(2)
        .refine((points) => points.length % 2 === 0),
    )
    .min(1),
});

const textPositionSchema = z.object({
  fontSize: z.number().positive().optional(),
  rotation: z.number().optional(),
});

export function inkBounds(ink: Ink): Rect {
  const xs = ink.paths.flatMap((path) => path.filter((_, index) => index % 2 === 0));
  const ys = ink.paths.flatMap((path) => path.filter((_, index) => index % 2 === 1));
  const half = ink.width / 2;
  return [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half];
}

type Shape = { readonly rects: Rect[]; readonly ink?: Ink; readonly fontSize?: number; readonly rotation?: number };

function shapeOf(annotation: ReaderAnnotation): Shape | undefined {
  if (annotation.type === "ink") {
    const ink = inkPositionSchema.safeParse(annotation.position);
    return ink.success ? { rects: [inkBounds(ink.data)], ink: { width: ink.data.width, paths: ink.data.paths } } : undefined;
  }
  const rects = rectsSchema.safeParse(annotation.position["rects"]);
  if (!rects.success) {
    return undefined;
  }
  if (annotation.type !== "text") {
    return { rects: rects.data };
  }
  const text = textPositionSchema.safeParse(annotation.position);
  const fontSize = text.success ? text.data.fontSize : undefined;
  const rotation = text.success && text.data.rotation !== undefined && text.data.rotation % 360 !== 0 ? text.data.rotation : undefined;
  return { rects: rects.data, ...(fontSize === undefined ? {} : { fontSize }), ...(rotation === undefined ? {} : { rotation }) };
}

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

export function readerToDraft(annotation: ReaderAnnotation, pageText: string | undefined): DraftResult {
  const shape = shapeOf(annotation);
  if (shape === undefined) {
    return { ok: false, reason: "no-position", message: `Annotation ${annotation.id} has no readable position on the page` };
  }
  const color = normalizeColor(annotation.color);
  if (color === undefined) {
    return { ok: false, reason: "bad-color", message: `Annotation ${annotation.id} has an unreadable colour ${annotation.color}` };
  }
  const quote = quotedKinds.includes(annotation.type) ? quoteFor(annotation.text ?? "", pageText) : undefined;
  const base = { kind: annotation.type, page: annotation.position.pageIndex, ...shape, color, comment: annotation.comment };
  return { ok: true, draft: quote === undefined ? base : { ...base, quote } };
}

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

export function sortIndexFor(page: number, rects: readonly Rect[]): string {
  const top = Math.max(0, ...rects.map((rect) => Math.max(rect[1], rect[3])));
  const fromTop = Math.min(99_999, Math.max(0, 99_999 - Math.round(top)));
  return `${pad(Math.min(page, 99_999), 5)}|${pad(0, 6)}|${pad(fromTop, 5)}`;
}

export type ReaderPosition =
  | { readonly pageIndex: number; readonly rects: readonly Rect[] }
  | { readonly pageIndex: number; readonly rects: readonly Rect[]; readonly fontSize: number; readonly rotation: number }
  | { readonly pageIndex: number; readonly width: number; readonly paths: readonly (readonly number[])[] };

export const defaultFontSize = 14;

export function positionOf(annotation: Pick<StoredAnnotation, "kind" | "page" | "rects" | "fontSize" | "rotation" | "ink">): ReaderPosition {
  if (annotation.kind === "ink" && annotation.ink !== undefined) {
    return { pageIndex: annotation.page, width: annotation.ink.width, paths: annotation.ink.paths };
  }
  if (annotation.kind === "text") {
    return { pageIndex: annotation.page, rects: annotation.rects, fontSize: annotation.fontSize ?? defaultFontSize, rotation: annotation.rotation ?? 0 };
  }
  return { pageIndex: annotation.page, rects: annotation.rects };
}

export interface ReaderAnnotationInput {
  readonly id: string;
  readonly type: KeptKind;
  readonly color: string;
  readonly sortIndex: string;
  readonly pageLabel: string;
  readonly position: ReaderPosition;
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
    position: positionOf(annotation),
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

function sameInk(a: Ink | undefined, b: Ink | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.width === b.width && a.paths.length === b.paths.length && a.paths.every((path, index) => path.length === b.paths[index]?.length && path.every((point, at) => point === b.paths[index]?.[at]));
}

export function movedOnPage(stored: PlacedAnnotation, draft: PlacedAnnotation): boolean {
  return (
    stored.page !== draft.page ||
    !sameRects(stored.rects, draft.rects) ||
    stored.quote?.exact !== draft.quote?.exact ||
    !sameInk(stored.ink, draft.ink) ||
    (stored.fontSize ?? defaultFontSize) !== (draft.fontSize ?? defaultFontSize) ||
    (stored.rotation ?? 0) !== (draft.rotation ?? 0)
  );
}

export function changeBetween(stored: PlacedAnnotation, draft: PlacedAnnotation): AnnotationChange {
  return {
    ...(stored.kind === draft.kind ? {} : { kind: draft.kind }),
    ...(stored.color === draft.color ? {} : { color: draft.color }),
    ...(stored.comment === draft.comment ? {} : { comment: draft.comment }),
  };
}
