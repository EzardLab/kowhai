import { useState, type SubmitEvent } from "react";
import type { FindPapersReport } from "../../shared/find-papers";
import { useFindPapers } from "../hooks/use-find-papers";
import { Button } from "../ui";
import { CandidateLists } from "./CandidateLists";
import { groupCandidates, outcomeLabel, reportHeadline, skippedRows } from "./find-papers-view";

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
        <CandidateLists groups={groups} confirm={confirm} reject={reject}>
          {report === null ? null : <Skipped report={report} />}
        </CandidateLists>
      </div>
    </section>
  );
}
