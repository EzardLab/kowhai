import { useState } from "react";
import type { ReviewClaim, ReviewPaper } from "../../shared/review";
import { useClassify } from "../hooks/use-classify";
import { useReview } from "../hooks/use-review";
import { EmptyState } from "../shell/EmptyState";
import { PanelHandle } from "../shell/PanelHandle";
import { Button, CaptureCard, Tag, TextField } from "../ui";
import { FolderSuggestions } from "./FolderSuggestions";
import { badgeLabel, badgeState, pickClaim, pickPaper, quoteNote, reviewProgress } from "./review-view";

type Mode = { readonly kind: "idle" } | { readonly kind: "edit"; readonly text: string } | { readonly kind: "reject"; readonly reason: string };

const idle: Mode = { kind: "idle" };

interface ClaimCardProps {
  readonly claim: ReviewClaim;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly onConfirm: (text?: string) => Promise<boolean>;
  readonly onReject: (reason: string) => Promise<boolean>;
}

function ClaimActions({ claim, onConfirm, onReject }: Omit<ClaimCardProps, "selected" | "onSelect">) {
  const [mode, setMode] = useState<Mode>(idle);
  const [busy, setBusy] = useState(false);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setMode(idle);
    }
    setBusy(false);
  };
  if (claim.state === "rejected") {
    return <p className="review-reason" data-testid="review-reason">{`退回原因：${claim.reason ?? ""}`}</p>;
  }
  if (claim.state === "verified") {
    return claim.originalText === undefined ? null : (
      <p className="review-reason" data-testid="review-original">{`AI 原本寫：${claim.originalText}`}</p>
    );
  }
  if (mode.kind === "edit") {
    return (
      <div className="review-form">
        <label className="k-field-label" htmlFor={`edit-${claim.id}`}>
          改寫主張
        </label>
        <textarea
          id={`edit-${claim.id}`}
          className="k-field-input review-textarea"
          data-testid="review-edit-text"
          value={mode.text}
          onChange={(event) => {
            setMode({ kind: "edit", text: event.target.value });
          }}
        />
        <div className="review-actions">
          <Button variant="primary" size="sm" data-testid="review-edit-save" disabled={busy || mode.text.trim() === ""} onClick={() => void run(onConfirm(mode.text))}>
            改好並確認
          </Button>
          <Button variant="quiet" size="sm" onClick={() => { setMode(idle); }}>
            取消
          </Button>
        </div>
      </div>
    );
  }
  if (mode.kind === "reject") {
    return (
      <div className="review-form">
        <TextField
          label="退回原因"
          data-testid="review-reject-reason"
          value={mode.reason}
          placeholder="例如：原文沒有這樣說"
          onChange={(event) => {
            setMode({ kind: "reject", reason: event.target.value });
          }}
        />
        <div className="review-actions">
          <Button variant="danger" size="sm" data-testid="review-reject-save" disabled={busy || mode.reason.trim() === ""} onClick={() => void run(onReject(mode.reason))}>
            退回
          </Button>
          <Button variant="quiet" size="sm" onClick={() => { setMode(idle); }}>
            取消
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="review-actions">
      <Button variant="primary" size="sm" data-testid="review-confirm" disabled={busy} onClick={() => void run(onConfirm())}>
        確認
      </Button>
      <Button size="sm" data-testid="review-edit" onClick={() => { setMode({ kind: "edit", text: claim.text }); }}>
        編輯
      </Button>
      <Button variant="quiet" size="sm" data-testid="review-reject" onClick={() => { setMode({ kind: "reject", reason: "" }); }}>
        退回
      </Button>
    </div>
  );
}

function ClaimCard({ claim, selected, onSelect, onConfirm, onReject }: ClaimCardProps) {
  const flagged = claim.quoteCheck !== "matched";
  return (
    <div
      className="review-card"
      data-testid="review-claim"
      data-claim-id={claim.id}
      data-state={claim.state}
      data-selected={selected}
      onFocusCapture={onSelect}
      onClick={onSelect}
    >
      <CaptureCard
        field={`第 ${String(claim.page)} 頁`}
        value={
          <>
            <span className="review-claim-text" data-testid="review-claim-text">{claim.text}</span>
            {flagged ? (
              <span className="review-flag" data-testid="review-quote-flag">
                <Tag tone="danger">引文不符</Tag>
              </span>
            ) : null}
          </>
        }
        state={badgeState(claim)}
        stateLabel={badgeLabel(claim)}
        actions={<ClaimActions claim={claim} onConfirm={onConfirm} onReject={onReject} />}
      />
    </div>
  );
}

function QuotePanel({ claim }: { readonly claim: ReviewClaim | undefined }) {
  if (claim === undefined) {
    return <p className="panel-empty">選一筆主張，這裡會顯示它引用的原文。</p>;
  }
  const note = quoteNote(claim.quoteCheck);
  return (
    <div className="review-quote" data-testid="review-quote" data-check={claim.quoteCheck}>
      <p className="text-label">{`第 ${String(claim.page)} 頁`}</p>
      <blockquote className="review-quote-text">
        {claim.quote.prefix === "" ? null : <span className="review-quote-context">{`…${claim.quote.prefix}`}</span>}
        <mark className="review-quote-exact" data-testid="review-quote-exact">
          {claim.quote.exact}
        </mark>
        {claim.quote.suffix === "" ? null : <span className="review-quote-context">{claim.quote.suffix}</span>}
      </blockquote>
      {note === undefined ? null : (
        <p className="review-quote-note" data-testid="review-quote-note">
          {note}
        </p>
      )}
    </div>
  );
}

function PaperPicker({ papers, current, onPick }: { readonly papers: readonly ReviewPaper[]; readonly current: ReviewPaper; readonly onPick: (id: string) => void }) {
  if (papers.length < 2) {
    return null;
  }
  return (
    <div className="review-papers" role="tablist" aria-label="論文">
      {papers.map((paper) => (
        <Button
          key={paper.id}
          role="tab"
          size="sm"
          variant={paper.id === current.id ? "primary" : "quiet"}
          aria-selected={paper.id === current.id}
          data-testid="review-paper-tab"
          onClick={() => {
            onPick(paper.id);
          }}
        >
          {`${paper.title}（${String(reviewProgress(paper).pending)}）`}
        </Button>
      ))}
    </div>
  );
}

type Tab = "claims" | "folders";

function ReviewTabs({ tab, claims, folders, onPick }: { readonly tab: Tab; readonly claims: number; readonly folders: number; readonly onPick: (tab: Tab) => void }) {
  const tabs: readonly { readonly id: Tab; readonly label: string; readonly count: number }[] = [
    { id: "claims", label: "主張", count: claims },
    { id: "folders", label: "分類建議", count: folders },
  ];
  return (
    <div className="review-tabs" role="tablist" aria-label="待確認的種類">
      {tabs.map((each) => (
        <Button
          key={each.id}
          role="tab"
          size="sm"
          variant={each.id === tab ? "primary" : "quiet"}
          aria-selected={each.id === tab}
          data-testid={`review-tab-${each.id}`}
          onClick={() => {
            onPick(each.id);
          }}
        >
          {each.count > 0 ? `${each.label}（${String(each.count)}）` : each.label}
        </Button>
      ))}
    </div>
  );
}

export function ReviewScreen() {
  const { papers, error, confirm, reject } = useReview();
  const folderSuggestions = useClassify();
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [paperId, setPaperId] = useState<string | null>(null);
  const [claimId, setClaimId] = useState<string | null>(null);
  const paper = pickPaper(papers ?? [], paperId);
  const selected = pickClaim(paper, claimId);
  const pendingClaims = (papers ?? []).reduce((sum, each) => sum + reviewProgress(each).pending, 0);
  const pendingFolders = folderSuggestions.suggestions?.length ?? 0;
  const tab: Tab = chosenTab ?? (pendingClaims === 0 && pendingFolders > 0 ? "folders" : "claims");
  const tabs = <ReviewTabs tab={tab} claims={pendingClaims} folders={pendingFolders} onPick={setTab} />;

  if (tab === "folders") {
    return (
      <section className="screen review-screen" aria-label="待確認" data-testid="review-screen">
        <div className="review-main">
          <div className="screen-head">
            {tabs}
            <p className="text-label">AI 的分類建議</p>
            <h1 className="text-title" data-testid="classify-title">
              把論文放進資料夾
            </h1>
          </div>
          <FolderSuggestions {...folderSuggestions} />
        </div>
      </section>
    );
  }

  if (papers !== null && paper === undefined) {
    return (
      <section className="screen review-screen" aria-label="待確認" data-testid="review-screen">
        <div className="review-main">
          <div className="screen-head">{tabs}</div>
          <EmptyState testId="review-empty" title="沒有要確認的 AI 擷取">
            請 AI 讀一篇論文後，它找到的主張會出現在這裡，等你逐筆確認、改寫或退回。
          </EmptyState>
        </div>
      </section>
    );
  }

  const progress = paper === undefined ? { pending: 0, done: 0, total: 0 } : reviewProgress(paper);
  return (
    <section className="screen review-screen" aria-label="待確認" data-testid="review-screen">
      <div className="review-main">
        <div className="screen-head">
          {tabs}
          <p className="text-label">AI 擷取的主張</p>
          <h1 className="text-title" data-testid="review-title">
            {paper?.title ?? "載入中…"}
          </h1>
          {paper === undefined ? null : <PaperPicker papers={papers ?? []} current={paper} onPick={(id) => { setPaperId(id); setClaimId(null); }} />}
          <div className="review-progress-row">
            <span data-testid="review-count">{`${String(progress.pending)} 個待確認`}</span>
            <progress className="review-progress" data-testid="review-progress" max={Math.max(progress.total, 1)} value={progress.done} />
            <span className="review-muted">{`${String(progress.done)} / ${String(progress.total)}`}</span>
          </div>
          {error === null ? null : (
            <p className="review-error" role="alert" data-testid="review-error">
              {error}
            </p>
          )}
        </div>
        <div className="review-grid" data-testid="review-cards">
          {paper?.claims.map((claim) => (
            <ClaimCard
              key={claim.id}
              claim={claim}
              selected={claim.id === selected?.id}
              onSelect={() => {
                setClaimId(claim.id);
              }}
              onConfirm={(text) => confirm(claim.id, text)}
              onReject={(reason) => reject(claim.id, reason)}
            />
          ))}
        </div>
      </div>
      <aside className="panel review-panel" aria-label="原文">
        <PanelHandle panel="review-quote" />
        <div className="panel-head">
          <span className="text-label">原文</span>
        </div>
        <QuotePanel claim={selected} />
      </aside>
    </section>
  );
}
