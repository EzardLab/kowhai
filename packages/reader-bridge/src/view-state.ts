import type { ReaderLocation } from "./boundaries/reader-window";

export function pageIndexFromViewState(state: unknown): number | undefined {
  if (typeof state !== "object" || state === null) {
    return undefined;
  }
  const page: unknown = Reflect.get(state, "pageIndex");
  return typeof page === "number" && Number.isInteger(page) && page >= 0 ? page : undefined;
}

export function locationFor(readerId: string | undefined, page: number): ReaderLocation {
  return readerId === undefined ? { pageIndex: page } : { annotationID: readerId };
}
