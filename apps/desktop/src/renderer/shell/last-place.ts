import { readerJumps } from "../reader/reader-jump";
import { readerOpens } from "../reader/reader-open";
import { placeMemoryIn, startingPoint } from "./place";

export const lastPlace = placeMemoryIn(window.localStorage);

export function returnToLastPlace(): void {
  const start = startingPoint(window.location.hash, lastPlace.current());
  if (start.hash !== window.location.hash) {
    window.location.replace(start.hash);
  }
  if (start.paperId !== null) {
    readerOpens.request({ paperId: start.paperId });
  }
}

export function reopenLastPaper(): void {
  const { paperId } = lastPlace.current();
  if (paperId !== null && readerOpens.pending() === null && readerJumps.pending() === null) {
    readerOpens.request({ paperId });
  }
}
