import { useState } from "react";
import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import { useReviewKeys } from "../hooks/use-review-keys";
import { Button, RejectForm, ReviewBadge } from "../ui";
import type { ReviewKey } from "./review-keys";
import { badgeLabel, badgeState, claimAfterHandling, claimBeside, handledClaims, pendingClaims, pickClaim, quoteNote } from "./review-view";

type Mode = { readonly kind: "edit"; readonly claimId: string; readonly text: string } | { readonly kind: "reject"; readonly claimId: string };

const rejectReasons = ["原文沒有這樣說", "不重要", "和別的論點重複"];

function Quote({ claim }: { readonly claim: ReviewClaim }) {
  const note = quoteNote(claim.quoteCheck);
  return (
    <div data-testid="review-quote" data-check={claim.quoteCheck}>
      <blockquote className="review-quote-text">
        {claim.quote.prefix === "" ? null : `…${claim.quote.prefix}`}
        <mark className="review-quote-exact" data-testid="review-quote-exact">
          {claim.quote.exact}
        </mark>
        {claim.quote.suffix}
      </blockquote>
      {note === undefined ? null : (
        <p className="review-quote-note" data-testid="review-quote-note">
          {note}
        </p>
      )}
    </div>
  );
}

function HandledClaim({ claim }: { readonly claim: ReviewClaim }) {
  return (
    <li className="review-handled-row" data-testid="review-claim" data-claim-id={claim.id} data-state={claim.state}>
      <span className="review-page" data-testid="review-page">{`第 ${String(claim.page)} 頁`}</span>
      <div className="k-list-text">
        <p data-testid="review-claim-text">{claim.text}</p>
        {claim.state === "rejected" ? (
          <p className="k-list-meta" data-testid="review-reason">{`退回原因：${claim.reason ?? ""}`}</p>
        ) : claim.originalText === undefined ? null : (
          <p className="k-list-meta" data-testid="review-original">{`AI 原本寫：${claim.originalText}`}</p>
        )}
      </div>
      <ReviewBadge state={badgeState(claim)}>{badgeLabel(claim)}</ReviewBadge>
    </li>
  );
}

interface EditFormProps {
  readonly text: string;
  readonly busy: boolean;
  readonly onChange: (text: string) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

function EditForm({ text, busy, onChange, onSave, onCancel }: EditFormProps) {
  return (
    <div className="review-edit">
      <textarea
        className="k-field-input review-textarea"
        aria-label="改寫論點"
        data-testid="review-edit-text"
        value={text}
        autoFocus
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onCancel();
          }
        }}
      />
      <Button variant="primary" size="sm" data-testid="review-edit-save" disabled={busy || text.trim() === ""} onClick={onSave}>
        改好並確認
      </Button>
      <Button variant="quiet" size="sm" onClick={onCancel}>
        取消
      </Button>
    </div>
  );
}

export interface ClaimListProps {
  readonly paper: ReviewPaper;
  readonly confirm: (claimId: string, text?: string) => Promise<boolean>;
  readonly reject: (claimId: string, reason: string) => Promise<boolean>;
  readonly onOpenPage: (claim: ReviewClaim) => void;
  readonly onNext: (() => void) | null;
}

export function ClaimList({ paper, confirm, reject, onOpenPage, onNext }: ClaimListProps) {
  const [claimId, setClaimId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const pending = pendingClaims(paper);
  const handled = handledClaims(paper);
  const selected = pickClaim(pending, claimId, afterId);
  const busy = pending.some((claim) => claim.id === savingId);
  const formOpen = pending.some((claim) => claim.id === mode?.claimId);

  const handle = async (claim: ReviewClaim, action: Promise<boolean>): Promise<void> => {
    setClaimId(claim.id);
    setAfterId(claimAfterHandling(pending, claim.id));
    setSavingId(claim.id);
    if (await action) {
      setMode((current) => (current?.claimId === claim.id ? null : current));
    }
    setSavingId((current) => (current === claim.id ? null : current));
  };
  const edit = (claim: ReviewClaim): void => {
    setClaimId(claim.id);
    setMode({ kind: "edit", claimId: claim.id, text: claim.text });
  };
  const startReject = (claim: ReviewClaim): void => {
    setClaimId(claim.id);
    setMode({ kind: "reject", claimId: claim.id });
  };
  const close = (): void => {
    setMode(null);
  };
  const move = (from: ReviewClaim, step: 1 | -1): void => {
    const to = claimBeside(pending, from.id, step) ?? from;
    setClaimId(to.id);
    document.querySelector<HTMLElement>(`[data-claim-id="${CSS.escape(to.id)}"]`)?.focus();
  };
  const onKey = (key: ReviewKey): void => {
    if (selected === undefined) {
      return;
    }
    switch (key) {
      case "next":
        move(selected, 1);
        return;
      case "previous":
        move(selected, -1);
        return;
      case "confirm":
        void handle(selected, confirm(selected.id));
        return;
      case "edit":
        edit(selected);
        return;
      case "reject":
        startReject(selected);
    }
  };
  useReviewKeys(!formOpen && !busy && selected !== undefined, onKey);

  return (
    <>
      {pending.length === 0 ? (
        <div className="review-finished" data-testid="review-finished">
          <p className="text-heading">這篇的論點都處理完了</p>
          <p className="k-list-meta">確認過的論點可以在筆記裡引用。</p>
          {onNext === null ? null : (
            <Button variant="primary" data-testid="review-next" onClick={onNext}>
              看下一項
            </Button>
          )}
        </div>
      ) : (
        <ul className="k-list" data-testid="review-cards">
          {pending.map((claim) => {
            const isSelected = claim.id === selected?.id;
            return (
              <li
                key={claim.id}
                className="k-list-row review-row"
                tabIndex={isSelected ? 0 : -1}
                data-testid="review-claim"
                data-claim-id={claim.id}
                data-state={claim.state}
                data-selected={isSelected}
                onFocusCapture={() => {
                  setClaimId(claim.id);
                }}
              >
                <span className="review-page" data-testid="review-page">{`第 ${String(claim.page)} 頁`}</span>
                <div className="k-list-text">
                  <p className="review-claim-text" data-testid="review-claim-text">
                    {claim.text}
                  </p>
                  <Quote claim={claim} />
                  <button
                    type="button"
                    className="review-open-page"
                    data-testid="review-open-page"
                    onClick={() => {
                      onOpenPage(claim);
                    }}
                  >
                    在 PDF 裡看
                  </button>
                </div>
                <div className="k-list-actions">
                  <Button variant={isSelected ? "primary" : "secondary"} size="sm" data-testid="review-confirm" disabled={busy} onClick={() => void handle(claim, confirm(claim.id))}>
                    確認
                  </Button>
                  <Button variant="quiet" size="sm" data-testid="review-edit" disabled={busy} onClick={() => { edit(claim); }}>
                    編輯
                  </Button>
                  <Button variant="quiet" size="sm" data-testid="review-reject" disabled={busy} onClick={() => { startReject(claim); }}>
                    退回
                  </Button>
                </div>
                {mode?.claimId !== claim.id ? null : mode.kind === "edit" ? (
                  <EditForm
                    text={mode.text}
                    busy={busy}
                    onChange={(text) => {
                      setMode({ ...mode, text });
                    }}
                    onSave={() => void handle(claim, confirm(claim.id, mode.text))}
                    onCancel={close}
                  />
                ) : (
                  <RejectForm
                    testId="review-reject"
                    reasons={rejectReasons}
                    placeholder="其他原因"
                    busy={busy}
                    onReject={(reason) => void handle(claim, reject(claim.id, reason))}
                    onCancel={close}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pending.length === 0 ? null : (
        <p className="review-keys">
          鍵盤：<kbd>↑</kbd> <kbd>↓</kbd> 換一個，<kbd>Enter</kbd> 確認，<kbd>E</kbd> 編輯，<kbd>R</kbd> 退回
        </p>
      )}
      {handled.length === 0 ? null : (
        <details className="k-more" data-testid="review-handled">
          <summary>{`已處理 ${String(handled.length)} 個`}</summary>
          <ul>
            {handled.map((claim) => (
              <HandledClaim key={claim.id} claim={claim} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
