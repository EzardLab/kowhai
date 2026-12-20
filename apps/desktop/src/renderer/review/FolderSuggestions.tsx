import { useState } from "react";
import type { ClassifySuggestion } from "../../shared/classify";
import type { FolderSuggestions as Suggestions } from "../hooks/use-classify";
import { EmptyState } from "../shell/EmptyState";
import { AgentReason, Button, RejectForm } from "../ui";
import { deletionNote, groupSuggestions, paperCount, suggestionTitle, type SuggestionGroup } from "./classify-view";

const rejectReasons = ["不屬於這個資料夾", "先不分類"];
const keepReasons = ["還需要", "先不刪"];

interface RowProps {
  readonly suggestion: ClassifySuggestion;
  readonly onAccept: () => Promise<boolean>;
  readonly onReject: (reason: string) => Promise<boolean>;
}

function SuggestionRow({ suggestion, onAccept, onReject }: RowProps) {
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const deletion = deletionNote(suggestion);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setRejecting(false);
    }
    setBusy(false);
  };
  return (
    <li className="k-list-row" data-testid="classify-suggestion" data-suggestion-id={suggestion.id}>
      <div className="k-list-text">
        <p className={suggestion.paperTitle === undefined ? "text-heading" : "text-paper-title"} data-testid="classify-paper">
          {suggestionTitle(suggestion)}
        </p>
        {suggestion.fromFolderPath === undefined ? null : (
          <p className="k-list-meta" data-testid="classify-from">{`從「${suggestion.fromFolderPath}」移到這裡`}</p>
        )}
        {deletion === undefined ? null : (
          <p className="k-list-meta" data-testid="classify-deletion">{deletion}</p>
        )}
        <AgentReason testId="classify-reason">{suggestion.reason}</AgentReason>
      </div>
      <div className="k-list-actions">
        <Button variant={deletion === undefined ? "secondary" : "danger"} size="sm" data-testid="classify-accept" disabled={busy} onClick={() => void run(onAccept())}>
          {deletion === undefined ? "同意" : "同意刪除"}
        </Button>
        <Button variant="quiet" size="sm" data-testid="classify-reject" disabled={busy} onClick={() => { setRejecting(true); }}>
          退回
        </Button>
      </div>
      {rejecting ? (
        <RejectForm
          testId="classify-reject"
          reasons={deletion === undefined ? rejectReasons : keepReasons}
          placeholder="其他原因"
          optional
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

function Group({ group, accept, reject }: { readonly group: SuggestionGroup; readonly accept: Suggestions["accept"]; readonly reject: Suggestions["reject"] }) {
  const [busy, setBusy] = useState(false);
  const ids = group.items.map((item) => item.id);
  const papers = paperCount(group.items);
  return (
    <section data-testid="classify-group" data-new={group.isNew} aria-label={group.label}>
      <header className="classify-group-head">
        <h2 className="text-heading" data-testid="classify-folder">
          {group.label}
        </h2>
        {group.isNew ? <span className="k-list-meta">新資料夾，同意時會建立</span> : null}
        {papers === 0 ? null : <span className="k-list-meta">{`${String(papers)} 篇`}</span>}
        {group.items.length > 1 && !group.deletes ? (
          <Button
            size="sm"
            className="classify-accept-group"
            data-testid="classify-accept-group"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void accept(ids).finally(() => {
                setBusy(false);
              });
            }}
          >
            {`全部同意（${String(group.items.length)}）`}
          </Button>
        ) : null}
      </header>
      <ul className="k-list">
        {group.items.map((item) => (
          <SuggestionRow key={item.id} suggestion={item} onAccept={() => accept([item.id])} onReject={(why) => reject(item.id, why)} />
        ))}
      </ul>
    </section>
  );
}

export function FolderSuggestions({ suggestions, error, accept, reject }: Suggestions) {
  const groups = groupSuggestions(suggestions ?? []);
  return (
    <>
      <header className="review-head">
        <h1 className="text-title" data-testid="classify-title">
          資料夾變更
        </h1>
        {groups.length === 0 ? null : (
          <p className="k-list-meta">
            <span data-testid="classify-count">{`${String(suggestions?.length ?? 0)} 個待確認`}</span>
            。同意後才會真的更改資料夾或刪除論文。
          </p>
        )}
      </header>
      {error === null ? null : (
        <p className="review-error" role="alert" data-testid="classify-error">
          {error}
        </p>
      )}
      {suggestions !== null && suggestions.length === 0 ? (
        <EmptyState testId="classify-empty" title="沒有待確認的資料夾變更">
          在 AI 對話裡請 AI 建資料夾、複製或搬移論文、刪除資料夾或論文後，它的建議會出現在這裡，等你同意或退回。
        </EmptyState>
      ) : (
        <div className="classify-list" data-testid="classify-list">
          {groups.map((group) => (
            <Group key={group.key} group={group} accept={accept} reject={reject} />
          ))}
        </div>
      )}
    </>
  );
}
