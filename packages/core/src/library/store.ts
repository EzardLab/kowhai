import * as Y from "yjs";
import type { z } from "zod";
import type { LibraryError, Result } from "./types";

export interface LibraryDeps {
  readonly now: () => string;
  readonly newId: () => string;
  readonly origin?: unknown;
}

export interface Library {
  readonly doc: Y.Doc;
  readonly now: () => string;
  readonly newId: () => string;
  readonly origin?: unknown;
}

export function openLibrary(doc: Y.Doc, deps: LibraryDeps): Library {
  return Object.freeze({ doc, now: deps.now, newId: deps.newId, origin: deps.origin ?? null });
}

export function withOrigin(library: Library, origin: unknown): Library {
  return Object.freeze({ ...library, origin });
}

export const collections = ["members", "papers", "annotations", "jobs", "claims", "paperCandidates", "paperCollections", "collectionSuggestions", "removalSuggestions", "paperSummaries", "comparisons", "comparisonCells"] as const;
export type Collection = (typeof collections)[number];

export function collection(library: Library, name: Collection): Y.Map<unknown> {
  return library.doc.getMap(name);
}

export function noteName(paperId: string): string {
  return `note:${paperId}`;
}

const collectedPaperPrefix = "paper:";

export function collectedPaperKey(paperId: string): string {
  return `${collectedPaperPrefix}${paperId}`;
}

export function collectedPaperIds(stored: Y.Map<unknown>): string[] {
  return [...stored.keys()].filter((key) => key.startsWith(collectedPaperPrefix)).map((key) => key.slice(collectedPaperPrefix.length));
}

export function entry(library: Library, name: Collection, id: string): Y.Map<unknown> | undefined {
  const value = collection(library, name).get(id);
  return value instanceof Y.Map ? value : undefined;
}

export function readEntry(library: Library, name: Collection, id: string): unknown {
  return entry(library, name, id)?.toJSON();
}

export function readAll(library: Library, name: Collection): unknown[] {
  const values: unknown[] = [];
  for (const value of collection(library, name).values()) {
    if (value instanceof Y.Map) {
      values.push(value.toJSON());
    }
  }
  return values;
}

export function setFields(target: Y.Map<unknown>, fields: object): void {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) {
      target.delete(key);
    } else {
      target.set(key, value);
    }
  }
}

export function insertEntry(library: Library, name: Collection, id: string, fields: object, extra?: Record<string, Y.Array<unknown>>): void {
  const created = new Y.Map<unknown>();
  setFields(created, fields);
  for (const [key, value] of Object.entries(extra ?? {})) {
    created.set(key, value);
  }
  collection(library, name).set(id, created);
}

export function transact(library: Library, apply: () => void): void {
  library.doc.transact(apply, library.origin ?? null);
}

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T>(error: LibraryError, message: string): Result<T> {
  return { ok: false, error, message };
}

export function check<Schema extends z.ZodType>(schema: Schema, value: unknown): Result<z.output<Schema>> {
  const parsed = schema.safeParse(value);
  return parsed.success ? ok(parsed.data) : fail("invalid-input", parsed.error.message);
}

export function byTimeThenId<T extends { readonly id: string }>(time: (value: T) => string): (a: T, b: T) => number {
  return (a, b) => {
    const left = time(a);
    const right = time(b);
    if (left !== right) {
      return left < right ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

export function parsedList<Schema extends z.ZodType>(schema: Schema, values: readonly unknown[]): z.output<Schema>[] {
  const result: z.output<Schema>[] = [];
  for (const value of values) {
    const parsed = schema.safeParse(value);
    if (parsed.success) {
      result.push(parsed.data);
    }
  }
  return result;
}
