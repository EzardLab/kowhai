import type { PaperCandidateView } from "../../shared/find-papers";
import { ReviewBadge } from "../ui";
import { sourceLine } from "./candidate-marks";

export function CandidateMarks({ candidate }: { readonly candidate: PaperCandidateView }) {
  const source = sourceLine(candidate);
  return (
    <>
      {source === "" ? null : (
        <p className="k-list-meta" data-testid="find-candidate-source">
          {source}
        </p>
      )}
      {candidate.inLibrary === true ? (
        <p className="k-list-meta" data-testid="find-candidate-in-library">
          <ReviewBadge state="confirmed">已在書庫</ReviewBadge>
        </p>
      ) : null}
    </>
  );
}
