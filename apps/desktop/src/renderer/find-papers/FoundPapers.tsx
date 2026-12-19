import type { FindPapersState } from "../hooks/use-find-papers";
import { EmptyState } from "../shell/EmptyState";
import { CandidateLists } from "./CandidateLists";
import { groupCandidates } from "./find-papers-view";

export function FoundPapers({ candidates, error, confirm, reject }: Pick<FindPapersState, "candidates" | "error" | "confirm" | "reject">) {
  const groups = groupCandidates(candidates ?? []);
  return (
    <>
      <header className="review-head">
        <h1 className="text-title" data-testid="found-title">
          找到的論文
        </h1>
        {groups.pending.length === 0 ? null : (
          <p className="k-list-meta">
            <span data-testid="found-count">{`${String(groups.pending.length)} 篇等你確認`}</span>
            。你加入的才會進書庫。
          </p>
        )}
      </header>
      {error === null ? null : (
        <p className="review-error" role="alert" data-testid="found-error">
          {error}
        </p>
      )}
      {candidates !== null && groups.pending.length === 0 ? (
        <EmptyState testId="found-empty" title="沒有等你確認的論文">
          請 AI 找論文後，找到的論文會出現在這裡，等你加入書庫或退回。
        </EmptyState>
      ) : null}
      <CandidateLists groups={groups} confirm={confirm} reject={reject} />
    </>
  );
}
