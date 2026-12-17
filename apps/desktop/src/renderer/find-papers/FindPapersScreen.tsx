import { useState, type SubmitEvent } from "react";
import type { FindPapersReport, PaperCandidateView } from "../../shared/find-papers";
import { Button, CaptureCard, Tag, TextField } from "../ui";
import { citationLine, groupCandidates, identifierLine, outcomeLabel, reportHeadline, skippedRows, stateLabel } from "./find-papers-view";
import { useFindPapers } from "../hooks/use-find-papers";

interface CandidateCardProps {
  readonly candidate: PaperCandidateView;
  readonly onConfirm: () => Promise<boolean>;
  readonly onReject: (reason: string) => Promise<boolean>;
}

function CandidateActions({ candidate, onConfirm, onReject }: CandidateCardProps) {
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setReason(null);
    }
    setBusy(false);
  };
  if (candidate.state === "rejected") {
    return <p className="find-muted" data-testid="find-reject-reason-shown">{`退回原因：${candidate.rejectReason ?? ""}`}</p>;
  }
  if (candidate.state === "verified") {
    return null;
  }
  if (reason !== null) {
    return (
      <div className="find-form">
        <TextField
          label="退回原因"
          data-testid="find-reject-reason"
          value={reason}
          placeholder="例如：跟主題無關"
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        <div className="find-actions">
          <Button variant="danger" size="sm" data-testid="find-reject-save" disabled={busy || reason.trim() === ""} onClick={() => void run(onReject(reason))}>
            退回
          </Button>
          <Button variant="quiet" size="sm" onClick={() => { setReason(null); }}>
            取消
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="find-actions">
      <Button variant="primary" size="sm" data-testid="find-confirm" disabled={busy} onClick={() => void run(onConfirm())}>
        加入書庫
      </Button>
      <Button variant="quiet" size="sm" data-testid="find-reject" onClick={() => { setReason(""); }}>
        退回
      </Button>
    </div>
  );
}

function CandidateCard(props: CandidateCardProps) {
  const { candidate } = props;
  const citation = citationLine(candidate);
  const identifiers = identifierLine(candidate);
  return (
    <div className="find-card" data-testid="find-candidate" data-candidate-id={candidate.id} data-state={candidate.state}>
      <CaptureCard
        field={identifiers === "" ? "論文" : identifiers}
        value={
          <>
            <span className="find-title" data-testid="find-candidate-title">{candidate.title}</span>
            {citation === "" ? null : <span className="find-muted find-citation">{citation}</span>}
            {candidate.state === "rejected" ? null : (
              <span className="find-why" data-testid="find-candidate-reason">
                <Tag tone="agent">AI</Tag>
                <span>{candidate.reason}</span>
              </span>
            )}
          </>
        }
        state={candidate.state === "verified" ? "confirmed" : candidate.state}
        stateLabel={stateLabel(candidate)}
        actions={<CandidateActions {...props} />}
      />
    </div>
  );
}

function Report({ report }: { readonly report: FindPapersReport }) {
  const skipped = skippedRows(report);
  return (
    <div className="find-report" data-testid="find-report" data-ok={report.ok}>
      <p className={report.ok ? "find-report-line" : "find-error"} data-testid="find-report-line">
        {reportHeadline(report)}
      </p>
      {skipped.length === 0 ? null : (
        <ul className="find-skipped" data-testid="find-skipped">
          {skipped.map((row, index) => (
            <li key={`${String(index)}-${row.title}`} data-outcome={row.outcome}>
              <span>{row.title}</span>
              <span className="find-muted">{` · ${outcomeLabel(row.outcome)}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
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

  const card = (candidate: PaperCandidateView) => (
    <CandidateCard
      key={candidate.id}
      candidate={candidate}
      onConfirm={() => confirm(candidate.id)}
      onReject={(reason) => reject(candidate.id, reason)}
    />
  );

  return (
    <section className="screen find-screen" aria-label="找論文" data-testid="find-screen">
      <div className="find-main">
        <div className="screen-head">
          <p className="text-label">AI 找論文</p>
          <h1 className="text-title">找論文</h1>
          <p className="find-muted">寫下研究主題，AI 會上網找相關論文。論文資料由 DOI 或 arXiv 查詢，每一篇都要你確認後才會加入書庫。</p>
          <form className="find-topic" onSubmit={onSubmit}>
            <TextField
              label="主題"
              data-testid="find-topic"
              value={topic}
              maxLength={500}
              placeholder="例如：熱流迴路的數位孿生"
              disabled={running}
              onChange={(event) => {
                setTopic(event.target.value);
              }}
            />
            <div className="find-actions">
              <Button variant="primary" type="submit" data-testid="find-start" disabled={running || topic.trim() === ""}>
                {running ? "找論文中…" : "開始找"}
              </Button>
              {running ? (
                <Button variant="quiet" data-testid="find-cancel" onClick={() => void cancel()}>
                  停止
                </Button>
              ) : null}
            </div>
          </form>
          {running ? (
            <p className="find-muted" data-testid="find-running" role="status">
              AI 正在搜尋與查詢論文，可能要幾分鐘。
            </p>
          ) : null}
          {report === null ? null : <Report report={report} />}
          {error === null ? null : (
            <p className="find-error" role="alert" data-testid="find-error">
              {error}
            </p>
          )}
          <p className="find-count" data-testid="find-count">{`${String(groups.pending.length)} 篇等你確認`}</p>
        </div>
        <div className="find-grid" data-testid="find-candidates">
          {groups.pending.map(card)}
        </div>
        {groups.done.length === 0 ? null : (
          <details className="find-done" data-testid="find-done">
            <summary>{`處理過的 ${String(groups.done.length)} 篇`}</summary>
            <div className="find-grid">{groups.done.map(card)}</div>
          </details>
        )}
      </div>
    </section>
  );
}
