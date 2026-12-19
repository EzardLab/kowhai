import { useState, type SubmitEvent } from "react";
import type { FindPapersReport, PaperCandidateView } from "../../shared/find-papers";
import { useFindPapers } from "../hooks/use-find-papers";
import { AgentReason, Button, RejectForm, ReviewBadge } from "../ui";
import { citationLine, groupCandidates, identifierLine, outcomeLabel, reportHeadline, skippedRows, stateLabel } from "./find-papers-view";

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

function Skipped({ report }: { readonly report: FindPapersReport }) {
  const skipped = skippedRows(report);
  return skipped.length === 0 ? null : (
    <details className="k-more" data-testid="find-skipped">
      <summary>{`這次有 ${String(skipped.length)} 篇沒有列入`}</summary>
      <ul>
        {skipped.map((row, index) => (
          <li key={`${String(index)}-${row.title}`} className="find-skipped-row" data-outcome={row.outcome}>
            <span>{row.title}</span>
            <span className="k-list-meta">{outcomeLabel(row.outcome)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function FindPapersScreen() {
  const { candidates, running, report, error, start, cancel, confirm, reject } = useFindPapers();
  const [topic, setTopic] = useState("");
  const groups = groupCandidates(candidates ?? []);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (topic.trim() !== "" && !running) {
      void start(topic);
    }
  };

  const row = (candidate: PaperCandidateView) => (
    <CandidateRow
      key={candidate.id}
      candidate={candidate}
      onConfirm={() => confirm(candidate.id)}
      onReject={(reason) => reject(candidate.id, reason)}
    />
  );

  return (
    <section className="screen find-screen" aria-label="找論文" data-testid="find-screen">
      <div className="find-main">
        <header className="find-head">
          <h1 className="text-title">找論文</h1>
          <p className="k-list-meta">AI 會上網找論文，並用 DOI 或 arXiv 查出正確資料。你加入的才會進書庫。</p>
        </header>
        <form className="find-topic" onSubmit={onSubmit}>
          <input
            className="k-field-input"
            aria-label="研究主題"
            data-testid="find-topic"
            value={topic}
            maxLength={500}
            placeholder="例如：熱流迴路的數位分身"
            disabled={running}
            onChange={(event) => {
              setTopic(event.target.value);
            }}
          />
          {running ? (
            <Button data-testid="find-cancel" onClick={() => void cancel()}>
              停止
            </Button>
          ) : (
            <Button variant="primary" type="submit" data-testid="find-start" disabled={topic.trim() === ""}>
              開始找
            </Button>
          )}
        </form>
        {error === null ? null : (
          <p className="find-error" role="alert" data-testid="find-error">
            {error}
          </p>
        )}
        {running ? (
          <p className="find-running" data-testid="find-running" role="status">
            <span className="find-running-dot" aria-hidden="true" />
            AI 正在搜尋與查詢論文，可能要幾分鐘。你可以先去別的畫面。
          </p>
        ) : null}
        {report === null ? null : (
          <p className={report.ok ? "find-report" : "find-error"} data-testid="find-report-line" data-ok={report.ok}>
            {reportHeadline(report)}
          </p>
        )}
        <h2 className="text-heading find-count" data-testid="find-count">{`${String(groups.pending.length)} 篇等你確認`}</h2>
        {groups.pending.length === 0 ? null : (
          <ul className="k-list" data-testid="find-candidates">
            {groups.pending.map(row)}
          </ul>
        )}
        {report === null ? null : <Skipped report={report} />}
        {groups.done.length === 0 ? null : (
          <details className="k-more" data-testid="find-done">
            <summary>{`處理過的 ${String(groups.done.length)} 篇`}</summary>
            <ul>{groups.done.map(row)}</ul>
          </details>
        )}
      </div>
    </section>
  );
}
