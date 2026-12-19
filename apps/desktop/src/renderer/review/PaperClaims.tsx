import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import type { ReviewList } from "../hooks/use-review";
import { ClaimList } from "./ClaimList";
import { reviewProgress } from "./review-view";

interface PaperClaimsProps extends Pick<ReviewList, "error" | "confirm" | "reject"> {
  readonly paper: ReviewPaper;
  readonly onOpenPage: (claim: ReviewClaim) => void;
  readonly onNext: (() => void) | null;
}

export function PaperClaims({ paper, error, confirm, reject, onOpenPage, onNext }: PaperClaimsProps) {
  return (
    <>
      <header className="review-head">
        <h1 className="text-title review-paper-title" data-testid="review-title">
          {paper.title}
        </h1>
        <p className="k-list-meta">
          <span data-testid="review-count">{`${String(reviewProgress(paper).pending)} 個待確認`}</span>
          {`，共 ${String(paper.claims.length)} 個論點`}
        </p>
      </header>
      {error === null ? null : (
        <p className="review-error" role="alert" data-testid="review-error">
          {error}
        </p>
      )}
      <ClaimList key={paper.id} paper={paper} confirm={confirm} reject={reject} onOpenPage={onOpenPage} onNext={onNext} />
    </>
  );
}
