import { useState } from "react";
import type { ReviewOutcome } from "../../shared/review";
import { Button, RejectForm } from "../ui";
import { summaryRejectReasons } from "./summary-card";

type Mode = { readonly kind: "edit"; readonly text: string } | { readonly kind: "reject" };

export interface SummaryActionsProps {
  readonly summaryId: string;
  readonly text: string;
}

export function SummaryActions({ summaryId, text }: SummaryActionsProps) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const settle = (outcome: Promise<ReviewOutcome>): void => {
    setBusy(true);
    setError(null);
    outcome.then(
      (result) => {
        setBusy(false);
        if (result.ok) {
          setMode(null);
        } else {
          setError(result.message);
        }
      },
      (reason: unknown) => {
        setBusy(false);
        setError(String(reason));
      },
    );
  };
  const close = (): void => {
    setMode(null);
  };

  return (
    <>
      {mode?.kind === "edit" ? (
        <div className="summary-edit">
          <textarea
            className="k-field-input summary-textarea"
            aria-label="改寫摘要"
            data-testid="summary-edit-text"
            value={mode.text}
            autoFocus
            onChange={(event) => {
              setMode({ kind: "edit", text: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                close();
              }
            }}
          />
          <div className="summary-actions">
            <Button
              variant="primary"
              size="sm"
              data-testid="summary-edit-save"
              disabled={busy || mode.text.trim() === ""}
              onClick={() => {
                settle(window.kowhai.summaries.confirm(summaryId, mode.text));
              }}
            >
              改好並確認
            </Button>
            <Button variant="quiet" size="sm" onClick={close}>
              取消
            </Button>
          </div>
        </div>
      ) : (
        <div className="summary-actions">
          <Button
            variant="primary"
            size="sm"
            data-testid="summary-confirm"
            disabled={busy || mode !== null}
            onClick={() => {
              settle(window.kowhai.summaries.confirm(summaryId));
            }}
          >
            確認
          </Button>
          <Button
            variant="quiet"
            size="sm"
            data-testid="summary-edit"
            disabled={busy}
            onClick={() => {
              setMode({ kind: "edit", text });
            }}
          >
            編輯
          </Button>
          <Button
            variant="quiet"
            size="sm"
            data-testid="summary-reject"
            disabled={busy}
            onClick={() => {
              setMode({ kind: "reject" });
            }}
          >
            拒絕
          </Button>
        </div>
      )}
      {mode?.kind === "reject" ? (
        <RejectForm
          testId="summary-reject"
          reasons={summaryRejectReasons}
          placeholder="其他原因"
          busy={busy}
          onReject={(reason) => {
            settle(window.kowhai.summaries.reject(summaryId, reason));
          }}
          onCancel={close}
        />
      ) : null}
      {error === null ? null : (
        <p className="summary-error" role="alert" data-testid="summary-error">
          {error}
        </p>
      )}
    </>
  );
}
