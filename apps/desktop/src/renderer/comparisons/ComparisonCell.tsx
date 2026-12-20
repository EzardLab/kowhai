import { useState } from "react";
import type { ComparisonCellView } from "../../shared/comparisons";
import { ClaimEditForm } from "../review/ClaimEditForm";
import { quoteNote } from "../review/review-view";
import { Button, RejectForm, ReviewBadge } from "../ui";
import type { CellContent } from "./comparison-view";

export const cellRejectReasons: readonly string[] = ["原文沒有這樣說", "沒有回答這個問題", "答錯了"];

type Mode = { readonly kind: "edit"; readonly cellId: string; readonly text: string } | { readonly kind: "reject"; readonly cellId: string };

export interface CellActions {
  readonly confirm: (cellId: string, text?: string) => Promise<boolean>;
  readonly reject: (cellId: string, reason: string) => Promise<boolean>;
  readonly openPage: (cell: ComparisonCellView) => void;
}

function QuoteLink({ cell, onOpen }: { readonly cell: ComparisonCellView; readonly onOpen: (cell: ComparisonCellView) => void }) {
  const note = quoteNote(cell.quoteCheck);
  return (
    <>
      <button
        type="button"
        className="compare-quote"
        data-testid="compare-quote"
        data-page={cell.page}
        title={`在 PDF 打開第 ${String(cell.page)} 頁`}
        onClick={() => {
          onOpen(cell);
        }}
      >
        <span className="compare-quote-page">{`第 ${String(cell.page)} 頁`}</span>
        <span className="compare-quote-text">{`「${cell.quote}」`}</span>
      </button>
      {note === undefined ? null : (
        <p className="compare-quote-note" data-testid="compare-quote-note">
          {note}
        </p>
      )}
    </>
  );
}

function PendingAnswer({ cell, actions }: { readonly cell: ComparisonCellView; readonly actions: CellActions }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setMode(null);
    }
    setBusy(false);
  };
  return (
    <div className="compare-pending" data-testid="compare-pending" data-cell-id={cell.id}>
      <ReviewBadge state="pending">AI 待確認</ReviewBadge>
      {mode?.kind === "edit" ? (
        <ClaimEditForm
          testId="compare-edit"
          text={mode.text}
          busy={busy}
          onChange={(text) => {
            setMode({ kind: "edit", cellId: cell.id, text });
          }}
          onSave={() => void run(actions.confirm(cell.id, mode.text))}
          onCancel={() => {
            setMode(null);
          }}
        />
      ) : (
        <p className="compare-answer-text" data-testid="compare-pending-text">
          {cell.text}
        </p>
      )}
      <QuoteLink cell={cell} onOpen={actions.openPage} />
      {mode?.kind === "reject" ? (
        <RejectForm
          testId="compare-reject"
          reasons={cellRejectReasons}
          placeholder="為什麼不對？"
          busy={busy}
          onReject={(reason) => void run(actions.reject(cell.id, reason))}
          onCancel={() => {
            setMode(null);
          }}
        />
      ) : mode === null ? (
        <div className="compare-actions">
          <Button variant="primary" size="sm" data-testid="compare-confirm" disabled={busy} onClick={() => void run(actions.confirm(cell.id))}>
            確認
          </Button>
          <Button
            size="sm"
            data-testid="compare-edit"
            disabled={busy}
            onClick={() => {
              setMode({ kind: "edit", cellId: cell.id, text: cell.text });
            }}
          >
            編輯
          </Button>
          <Button
            variant="quiet"
            size="sm"
            data-testid="compare-reject"
            disabled={busy}
            onClick={() => {
              setMode({ kind: "reject", cellId: cell.id });
            }}
          >
            拒絕
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export interface ComparisonCellProps {
  readonly paperId: string;
  readonly questionId: string;
  readonly content: CellContent;
  readonly actions: CellActions;
}

export function ComparisonCell({ paperId, questionId, content, actions }: ComparisonCellProps) {
  const { answer, pending } = content;
  const state = pending.length > 0 ? "pending" : answer === undefined ? "empty" : "verified";
  return (
    <td className="compare-cell" data-testid="compare-cell" data-paper-id={paperId} data-question-id={questionId} data-state={state}>
      {answer === undefined ? null : (
        <div className="compare-answer" data-testid="compare-answer" data-cell-id={answer.id}>
          <p className="compare-answer-text" data-testid="compare-answer-text">
            {answer.text}
          </p>
          {answer.originalText === undefined ? null : <p className="k-list-meta" data-testid="compare-original">{`AI 原本寫：${answer.originalText}`}</p>}
          <QuoteLink cell={answer} onOpen={actions.openPage} />
        </div>
      )}
      {pending.map((cell) => (
        <PendingAnswer key={cell.id} cell={cell} actions={actions} />
      ))}
      {state === "empty" ? (
        <span className="compare-empty-cell" aria-label="還沒有答案">
          —
        </span>
      ) : null}
    </td>
  );
}
