import { useState, type ReactNode } from "react";
import type { PaperCandidateView } from "../../shared/find-papers";
import type { FindPapersState } from "../hooks/use-find-papers";
import { AgentReason, Button, RejectForm, ReviewBadge } from "../ui";
import { CandidateMarks } from "./CandidateMarks";
import { citationLine, identifierLine, stateLabel, type CandidateGroups } from "./find-papers-view";

const rejectReasons = ["跟主題無關", "已經讀過", "品質不夠"];

interface CandidateRowProps {
  readonly candidate: PaperCandidateView;
  readonly onConfirm: () => Promise<boolean>;
  readonly onReject: (reason: string) => Promise<boolean>;
}

function CandidateRow({ candidate, onConfirm, onReject }: CandidateRowProps) {
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const citation = citationLine(candidate);
  const identifiers = identifierLine(candidate);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setRejecting(false);
    }
    setBusy(false);
  };
  return (
    <li className="k-list-row" data-testid="find-candidate" data-candidate-id={candidate.id} data-state={candidate.state}>
      <div className="k-list-text">
        <p className="text-paper-title" data-testid="find-candidate-title">
          {candidate.title}
        </p>
        {citation === "" ? null : <p className="k-list-meta">{citation}</p>}
        {identifiers === "" ? null : <p className="k-list-meta text-mono">{identifiers}</p>}
        <CandidateMarks candidate={candidate} />
        <AgentReason testId="find-candidate-reason">{candidate.reason}</AgentReason>
        {candidate.state === "rejected" ? (
          <p className="k-list-meta" data-testid="find-reject-reason-shown">{`退回原因：${candidate.rejectReason ?? ""}`}</p>
        ) : null}
      </div>
      <div className="k-list-actions">
        {candidate.state === "pending" ? (
          <>
            <Button size="sm" data-testid="find-confirm" disabled={busy} onClick={() => void run(onConfirm())}>
              加入書庫
            </Button>
            <Button variant="quiet" size="sm" data-testid="find-reject" disabled={busy} onClick={() => { setRejecting(true); }}>
              退回
            </Button>
          </>
        ) : (
          <ReviewBadge state={candidate.state === "verified" ? "confirmed" : "rejected"}>{stateLabel(candidate)}</ReviewBadge>
        )}
      </div>
      {rejecting && candidate.state === "pending" ? (
        <RejectForm
          testId="find-reject"
          reasons={rejectReasons}
          placeholder="其他原因"
          busy={busy}
          onReject={(reason) => void run(onReject(reason))}
          onCancel={() => {
            setRejecting(false);
          }}
        />
      ) : null}
    </li>
  );
}

interface CandidateListsProps extends Pick<FindPapersState, "confirm" | "reject"> {
  readonly groups: CandidateGroups;
  readonly children?: ReactNode;
}

export function CandidateLists({ groups, confirm, reject, children }: CandidateListsProps) {
  const row = (candidate: PaperCandidateView) => (
    <CandidateRow
      key={candidate.id}
      candidate={candidate}
      onConfirm={() => confirm(candidate.id)}
      onReject={(reason) => reject(candidate.id, reason)}
    />
  );
  return (
    <>
      {groups.pending.length === 0 ? null : (
        <ul className="k-list" data-testid="find-candidates">
          {groups.pending.map(row)}
        </ul>
      )}
      {children}
      {groups.done.length === 0 ? null : (
        <details className="k-more" data-testid="find-done">
          <summary>{`處理過的 ${String(groups.done.length)} 篇`}</summary>
          <ul>{groups.done.map(row)}</ul>
        </details>
      )}
    </>
  );
}
