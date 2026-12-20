import { useState, type ReactNode } from "react";
import type { ReviewOutcome } from "../../shared/review";
import { ClaimEditForm } from "../review/ClaimEditForm";
import { claimRejectReasons } from "../review/review-view";
import { Button, RejectForm } from "../ui";
import type { ShownClaim } from "./reader-claims";

type Mode = { readonly kind: "edit"; readonly text: string } | { readonly kind: "reject" };

interface PendingClaimActionsProps {
  readonly claim: ShownClaim;
  readonly onFormChange: (open: boolean) => void;
  readonly children: ReactNode;
}

export function PendingClaimActions({ claim, onFormChange, children }: PendingClaimActionsProps) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (form: Mode): void => {
    setMode(form);
    onFormChange(true);
  };
  const close = (): void => {
    setMode(null);
    onFormChange(false);
  };
  const fail = (message: string): void => {
    setError(message);
    setBusy(false);
  };
  const settle = (outcome: Promise<ReviewOutcome>): void => {
    setBusy(true);
    setError(null);
    outcome.then(
      (result) => {
        if (!result.ok) {
          fail(result.message);
        }
      },
      (reason: unknown) => {
        fail(String(reason));
      },
    );
  };

  return (
    <>
      <div className="annotation-actions">
        {children}
        <Button
          variant="primary"
          size="sm"
          data-testid="reader-claim-confirm"
          disabled={busy || mode !== null}
          onClick={() => {
            settle(window.kowhai.review.confirm(claim.id));
          }}
        >
          確認
        </Button>
        <Button
          variant="quiet"
          size="sm"
          data-testid="reader-claim-edit"
          disabled={busy}
          onClick={() => {
            open({ kind: "edit", text: claim.text });
          }}
        >
          編輯
        </Button>
        <Button
          variant="quiet"
          size="sm"
          data-testid="reader-claim-reject"
          disabled={busy}
          onClick={() => {
            open({ kind: "reject" });
          }}
        >
          退回
        </Button>
      </div>
      {mode === null ? null : mode.kind === "edit" ? (
        <ClaimEditForm
          testId="reader-claim-edit"
          text={mode.text}
          busy={busy}
          onChange={(text) => {
            setMode({ kind: "edit", text });
          }}
          onSave={() => {
            settle(window.kowhai.review.confirm(claim.id, mode.text));
          }}
          onCancel={close}
        />
      ) : (
        <RejectForm
          testId="reader-claim-reject"
          reasons={claimRejectReasons}
          placeholder="其他原因"
          busy={busy}
          onReject={(reason) => {
            settle(window.kowhai.review.reject(claim.id, reason));
          }}
          onCancel={close}
        />
      )}
      {error === null ? null : (
        <p className="reader-claim-error" role="alert" data-testid="reader-claim-error">
          {error}
        </p>
      )}
    </>
  );
}
