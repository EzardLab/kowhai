import { useState, type KeyboardEvent, type SubmitEvent } from "react";
import { paperDetailNames, type PaperDetailName, type PaperDetailsBridge, type PaperDetailsView } from "../../shared/paper-details-api";
import { usePaperDetails } from "../hooks/use-paper-details";
import { Button, TextField } from "../ui";
import { EditedMark } from "./EditedMark";
import { checkForm, detailLabels, formFrom, type DetailsErrors, type DetailsForm } from "./paper-details-form";
import type { LibraryPaper } from "./papers";
import "./paper-details.css";

function PlainDetails({ paper }: { readonly paper: LibraryPaper }) {
  const source = [paper.authors, paper.venue, paper.year === undefined ? undefined : String(paper.year)]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <>
      <p className="text-paper-title paper-detail-title">{paper.title}</p>
      <p className="paper-detail-source">{source}</p>
      {paper.doi === undefined ? null : <p className="text-mono paper-detail-doi">{paper.doi}</p>}
    </>
  );
}

const clearable = ["year", "venue", "doi", "abstract"] as const;

export function MarkedDetails({
  paper,
  view,
  missing,
  error,
  onEdit,
}: {
  readonly paper: LibraryPaper;
  readonly view: PaperDetailsView | null;
  readonly missing: boolean;
  readonly error: string | null;
  readonly onEdit: () => void;
}) {
  const edits = view?.edits ?? {};
  const parts: { readonly detail: PaperDetailName; readonly text: string }[] = [{ detail: "authors", text: paper.authors }];
  if (paper.venue !== undefined) {
    parts.push({ detail: "venue", text: paper.venue });
  }
  if (paper.year !== undefined) {
    parts.push({ detail: "year", text: String(paper.year) });
  }
  const abstract = view?.values.abstract ?? null;
  const cleared = clearable.filter((name) => view !== null && view.values[name] === null && edits[name] !== undefined);
  return (
    <>
      <div className="paper-details-head">
        <p className="text-paper-title paper-detail-title" data-testid="paper-detail-title">
          {paper.title}
          <EditedMark detail="title" note={edits.title} />
        </p>
        <Button variant="quiet" size="sm" data-testid="paper-details-edit" disabled={view === null} onClick={onEdit}>
          編輯
        </Button>
      </div>
      <p className="paper-detail-source" data-testid="paper-detail-source">
        {parts.map((part, index) => (
          <span key={part.detail}>
            {index === 0 ? null : " · "}
            {part.text}
            <EditedMark detail={part.detail} note={edits[part.detail]} />
          </span>
        ))}
      </p>
      {paper.doi === undefined ? null : (
        <p className="text-mono paper-detail-doi" data-testid="paper-detail-doi">
          {view?.values.doi ?? paper.doi}
          <EditedMark detail="doi" note={edits.doi} />
        </p>
      )}
      {abstract === null ? null : (
        <p className="paper-detail-abstract" data-testid="paper-detail-abstract">
          {abstract}
          <EditedMark detail="abstract" note={edits.abstract} />
        </p>
      )}
      {cleared.length === 0 ? null : (
        <p className="paper-detail-source" data-testid="paper-detail-cleared">
          {cleared.map((name, index) => (
            <span key={name}>
              {index === 0 ? null : "、"}
              {`${detailLabels[name]}已清空`}
              <EditedMark detail={name} note={edits[name]} />
            </span>
          ))}
        </p>
      )}
      {missing ? (
        <p className="paper-detail-source paper-details-failure" role="status" data-testid="paper-details-missing">
          找不到這篇論文，可能已經在另一台電腦刪掉了，所以不能編輯。
        </p>
      ) : null}
      {error === null ? null : (
        <p className="paper-detail-source paper-details-failure" role="alert" data-testid="paper-details-load-error">
          讀不到這篇論文的資料，所以還不能編輯：{error}
        </p>
      )}
    </>
  );
}

function DetailsEditor({
  paperId,
  view,
  source,
  onDone,
}: {
  readonly paperId: string;
  readonly view: PaperDetailsView;
  readonly source: PaperDetailsBridge;
  readonly onDone: () => void;
}) {
  const [base] = useState(view.values);
  const [edited] = useState(() => new Set(paperDetailNames.filter((name) => view.edits[name] !== undefined)));
  const [form, setForm] = useState<DetailsForm>(() => formFrom(base));
  const [errors, setErrors] = useState<DetailsErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) {
      return;
    }
    const checked = checkForm(base, form, edited);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    if (Object.keys(checked.edit).length === 0 && checked.reset.length === 0) {
      onDone();
      return;
    }
    setSaving(true);
    setFailure(null);
    source.editPaperDetails({ paperId, edit: checked.edit, reset: checked.reset }).then(
      (outcome) => {
        setSaving(false);
        if (outcome.ok) {
          onDone();
        } else {
          setFailure(outcome.message);
        }
      },
      (reason: unknown) => {
        setSaving(false);
        setFailure(`沒有儲存：${String(reason)}`);
      },
    );
  };

  const cancelOnEscape = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      onDone();
    }
  };

  const field = (name: PaperDetailName) => ({
    value: form[name],
    onChange: (event: { readonly target: { readonly value: string } }) => {
      setForm((current) => ({ ...current, [name]: event.target.value }));
    },
  });

  const abstractError = errors.abstract;
  return (
    <form className="paper-details-form" aria-label="編輯論文資料" data-testid="paper-details-form" onSubmit={save} onKeyDown={cancelOnEscape}>
      <TextField label={detailLabels.title} autoFocus data-testid="paper-details-field-title" {...field("title")} {...(errors.title === undefined ? {} : { error: errors.title })} />
      <TextField
        label={detailLabels.authors}
        hint="姓, 名；多位作者用分號隔開"
        data-testid="paper-details-field-authors" {...field("authors")}
        {...(errors.authors === undefined ? {} : { error: errors.authors })}
      />
      <div className="paper-details-form-row">
        <TextField label={detailLabels.year} inputMode="numeric" data-testid="paper-details-field-year" {...field("year")} {...(errors.year === undefined ? {} : { error: errors.year })} />
        <TextField label={detailLabels.venue} data-testid="paper-details-field-venue" {...field("venue")} {...(errors.venue === undefined ? {} : { error: errors.venue })} />
      </div>
      <TextField label={detailLabels.doi} className="paper-details-doi" data-testid="paper-details-field-doi" {...field("doi")} {...(errors.doi === undefined ? {} : { error: errors.doi })} />
      <div className={abstractError === undefined ? "k-field" : "k-field k-field-invalid"}>
        <label className="k-field-label" htmlFor={`paper-details-abstract-${paperId}`}>
          {detailLabels.abstract}
        </label>
        <textarea
          id={`paper-details-abstract-${paperId}`}
          className="k-field-input paper-details-abstract"
          rows={5}
          aria-invalid={abstractError !== undefined}
          data-testid="paper-details-field-abstract"
          {...field("abstract")}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {abstractError === undefined ? <p className="k-field-hint">Shift+Enter 換行</p> : <p className="k-field-error">{abstractError}</p>}
      </div>
      <p className="paper-detail-source">Enter 儲存，Esc 取消。</p>
      {failure === null ? null : (
        <p className="paper-detail-source paper-details-failure" role="alert" data-testid="paper-details-error">
          {failure}
        </p>
      )}
      <div className="paper-detail-row">
        <Button variant="primary" size="sm" type="submit" data-testid="paper-details-save" disabled={saving}>
          {saving ? "儲存中…" : "儲存"}
        </Button>
        <Button variant="secondary" size="sm" data-testid="paper-details-cancel" onClick={onDone}>
          取消
        </Button>
      </div>
    </form>
  );
}

function EditableDetails({ paper, source }: { readonly paper: LibraryPaper; readonly source: PaperDetailsBridge }) {
  const { view, error, missing } = usePaperDetails(source, paper.id, paper);
  const [editing, setEditing] = useState(false);
  if (editing && view !== null) {
    return (
      <DetailsEditor
        paperId={paper.id}
        view={view}
        source={source}
        onDone={() => {
          setEditing(false);
        }}
      />
    );
  }
  return (
    <MarkedDetails
      paper={paper}
      view={view}
      missing={missing}
      error={error}
      onEdit={() => {
        setEditing(true);
      }}
    />
  );
}

export function PaperDetails({ paper, source }: { readonly paper: LibraryPaper; readonly source: PaperDetailsBridge | undefined }) {
  return source === undefined ? <PlainDetails paper={paper} /> : <EditableDetails paper={paper} source={source} />;
}
