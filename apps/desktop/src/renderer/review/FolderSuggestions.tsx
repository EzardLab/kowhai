import { useState } from "react";
import type { ClassifySuggestion } from "../../shared/classify";
import type { FolderSuggestions as Suggestions } from "../hooks/use-classify";
import { EmptyState } from "../shell/EmptyState";
import { Button, Tag, TextField } from "../ui";
import { groupSuggestions, paperCount, type SuggestionGroup } from "./classify-view";

interface RowProps {
  readonly suggestion: ClassifySuggestion;
  readonly onAccept: () => Promise<boolean>;
  readonly onReject: (reason: string) => Promise<boolean>;
}

function SuggestionRow({ suggestion, onAccept, onReject }: RowProps) {
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setReason(null);
    }
    setBusy(false);
  };
  return (
    <li className="classify-row" data-testid="classify-suggestion" data-suggestion-id={suggestion.id}>
      <div className="classify-row-text">
        <span className="classify-paper" data-testid="classify-paper">
          {suggestion.paperTitle ?? "建立空資料夾"}
        </span>
        {suggestion.fromFolderPath === undefined ? null : (
          <span className="review-muted" data-testid="classify-from">{`從「${suggestion.fromFolderPath}」移到這裡`}</span>
        )}
        <span className="review-muted" data-testid="classify-reason">{`AI 的理由：${suggestion.reason}`}</span>
      </div>
      {reason === null ? (
        <div className="review-actions">
          <Button variant="primary" size="sm" data-testid="classify-accept" disabled={busy} onClick={() => void run(onAccept())}>
            同意
          </Button>
          <Button variant="quiet" size="sm" data-testid="classify-reject" disabled={busy} onClick={() => { setReason(""); }}>
            退回
          </Button>
        </div>
      ) : (
        <div className="review-form classify-reject-form">
          <TextField
            label="退回原因（可不填）"
            data-testid="classify-reject-reason"
            value={reason}
            placeholder="例如：這篇比較適合放在別的資料夾"
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
          <div className="review-actions">
            <Button variant="danger" size="sm" data-testid="classify-reject-save" disabled={busy} onClick={() => void run(onReject(reason))}>
              退回
            </Button>
            <Button variant="quiet" size="sm" onClick={() => { setReason(null); }}>
              取消
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function Group({ group, accept, reject }: { readonly group: SuggestionGroup; readonly accept: Suggestions["accept"]; readonly reject: Suggestions["reject"] }) {
  const [busy, setBusy] = useState(false);
  const ids = group.items.map((item) => item.id);
  const papers = paperCount(group.items);
  return (
    <section className="classify-group" data-testid="classify-group" data-new={group.isNew} aria-label={group.label}>
      <header className="classify-group-head">
        <div className="classify-group-title">
          <h2 className="classify-folder" data-testid="classify-folder">
            {group.label}
          </h2>
          {group.isNew ? <Tag tone="agent">新資料夾，同意時會建立</Tag> : null}
          {papers === 0 ? null : <span className="review-muted">{`${String(papers)} 篇`}</span>}
        </div>
        {group.items.length > 1 ? (
          <Button
            size="sm"
            data-testid="classify-accept-group"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void accept(ids).finally(() => {
                setBusy(false);
              });
            }}
          >
            {`整組同意（${String(group.items.length)}）`}
          </Button>
        ) : null}
      </header>
      <ul className="classify-rows">
        {group.items.map((item) => (
          <SuggestionRow key={item.id} suggestion={item} onAccept={() => accept([item.id])} onReject={(why) => reject(item.id, why)} />
        ))}
      </ul>
    </section>
  );
}

export function FolderSuggestions({ suggestions, error, accept, reject }: Suggestions) {
  if (suggestions !== null && suggestions.length === 0) {
    return (
      <EmptyState testId="classify-empty" title="沒有待確認的分類建議">
        在 AI 對話裡請 Claude 建資料夾、複製或搬移論文後，它的建議會出現在這裡，依資料夾分組，等你同意或退回。
      </EmptyState>
    );
  }
  const groups = groupSuggestions(suggestions ?? []);
  return (
    <div className="classify-list" data-testid="classify-list">
      <div className="review-progress-row">
        <span data-testid="classify-count">{`${String(suggestions?.length ?? 0)} 個待確認，分到 ${String(groups.length)} 個資料夾`}</span>
      </div>
      {error === null ? null : (
        <p className="review-error" role="alert" data-testid="classify-error">
          {error}
        </p>
      )}
      {groups.map((group) => (
        <Group key={group.key} group={group} accept={accept} reject={reject} />
      ))}
    </div>
  );
}
