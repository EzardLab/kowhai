import type { PaperCandidateView } from "../../shared/find-papers";

export function sourceLine(candidate: PaperCandidateView): string {
  return candidate.source === undefined ? "" : `與「${candidate.source}」相關`;
}
