import * as Y from "yjs";
import { requireMember } from "./members";
import { listPapers, requirePaper } from "./papers";
import { annotationSchema, replySchema } from "./schemas";
import {
  byTimeThenId,
  check,
  collection,
  entry,
  fail,
  insertEntry,
  ok,
  parsedList,
  readAll,
  readEntry,
  setFields,
  transact,
  type Library,
} from "./store";
import type { Annotation, Ink, Reply, Result, TextQuote } from "./types";

export interface NewAnnotation {
  readonly paperId: string;
  readonly kind: Annotation["kind"];
  readonly page: number;
  readonly rects: Annotation["rects"];
  readonly quote?: TextQuote;
  readonly fontSize?: number;
  readonly rotation?: number;
  readonly ink?: Ink;
  readonly color: string;
  readonly comment?: string;
  readonly visibility?: Annotation["visibility"];
}

export interface AnnotationChange {
  readonly kind?: Annotation["kind"];
  readonly color?: string;
  readonly comment?: string;
  readonly visibility?: Annotation["visibility"];
}

const changeSchema = annotationSchema.pick({ kind: true, color: true, comment: true, visibility: true }).partial();

type Shape = Pick<Annotation, "kind" | "fontSize" | "rotation" | "ink">;

function shapeProblem(shape: Shape): string | undefined {
  if (shape.kind === "ink" && shape.ink === undefined) {
    return "An ink annotation needs its strokes";
  }
  if (shape.kind !== "ink" && shape.ink !== undefined) {
    return `A ${shape.kind} annotation has no strokes`;
  }
  if (shape.kind !== "text" && (shape.fontSize !== undefined || shape.rotation !== undefined)) {
    return `Only a text box has a font size or rotation, not a ${shape.kind} annotation`;
  }
  return undefined;
}

export function addAnnotation(library: Library, by: string, input: NewAnnotation): Result<Annotation> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const paper = requirePaper(library, input.paperId);
  if (!paper.ok) {
    return paper;
  }
  const at = library.now();
  const checked = check(annotationSchema, {
    ...input,
    comment: input.comment ?? "",
    visibility: input.visibility ?? "team",
    id: library.newId(),
    authorId: by,
    createdAt: at,
    updatedAt: at,
    replies: [],
  });
  if (!checked.ok) {
    return checked;
  }
  const problem = shapeProblem(checked.value);
  if (problem !== undefined) {
    return fail("invalid-input", problem);
  }
  const annotation = checked.value;
  transact(library, () => {
    insertEntry(library, "annotations", annotation.id, { ...annotation, replies: undefined }, { replies: new Y.Array<unknown>() });
  });
  return ok(checked.value);
}

export function getAnnotation(library: Library, id: string): Annotation | undefined {
  const parsed = annotationSchema.safeParse(readEntry(library, "annotations", id));
  return parsed.success ? parsed.data : undefined;
}

const byPageThenTime = (a: Annotation, b: Annotation): number => a.page - b.page || byTimeThenId<Annotation>((annotation) => annotation.createdAt)(a, b);

function visibleAnnotations(library: Library, viewerId: string): Annotation[] {
  return parsedList(annotationSchema, readAll(library, "annotations")).filter((annotation) => annotation.visibility === "team" || annotation.authorId === viewerId);
}

export function listAnnotations(library: Library, paperId: string, viewerId: string): Annotation[] {
  return visibleAnnotations(library, viewerId)
    .filter((annotation) => annotation.paperId === paperId)
    .sort(byPageThenTime);
}

export function listVisibleAnnotations(library: Library, viewerId: string): Annotation[] {
  const byPaper = new Map<string, Annotation[]>();
  for (const annotation of visibleAnnotations(library, viewerId)) {
    const list = byPaper.get(annotation.paperId);
    if (list === undefined) {
      byPaper.set(annotation.paperId, [annotation]);
    } else {
      list.push(annotation);
    }
  }
  return listPapers(library).flatMap((paper) => (byPaper.get(paper.id) ?? []).sort(byPageThenTime));
}

export function updateAnnotation(library: Library, id: string, change: AnnotationChange): Result<Annotation> {
  const target = entry(library, "annotations", id);
  const current = getAnnotation(library, id);
  if (target === undefined || current === undefined) {
    return fail("annotation-not-found", `No annotation ${id}`);
  }
  const checked = check(changeSchema, change);
  if (!checked.ok) {
    return checked;
  }
  const problem = shapeProblem({ ...current, kind: checked.value.kind ?? current.kind });
  if (problem !== undefined) {
    return fail("invalid-input", problem);
  }
  const fields = Object.fromEntries(Object.entries(checked.value).filter(([, value]) => value !== undefined));
  if (Object.keys(fields).length > 0) {
    transact(library, () => {
      setFields(target, { ...fields, updatedAt: library.now() });
    });
  }
  return requireAnnotation(library, id);
}

export function removeAnnotation(library: Library, id: string): Result<Annotation> {
  const annotation = getAnnotation(library, id);
  if (annotation === undefined) {
    return fail("annotation-not-found", `No annotation ${id}`);
  }
  transact(library, () => {
    collection(library, "annotations").delete(id);
  });
  return ok(annotation);
}

export function replyToAnnotation(library: Library, by: string, annotationId: string, text: string): Result<Reply> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const target = entry(library, "annotations", annotationId);
  const replies = target?.get("replies");
  if (target === undefined || !(replies instanceof Y.Array) || getAnnotation(library, annotationId) === undefined) {
    return fail("annotation-not-found", `No annotation ${annotationId}`);
  }
  const checked = check(replySchema, { id: library.newId(), authorId: by, text, createdAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  transact(library, () => {
    replies.push([checked.value]);
  });
  return ok(checked.value);
}

function requireAnnotation(library: Library, id: string): Result<Annotation> {
  const annotation = getAnnotation(library, id);
  return annotation === undefined ? fail("annotation-not-found", `No annotation ${id}`) : ok(annotation);
}
