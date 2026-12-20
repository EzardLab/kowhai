import type { StoredAnnotation } from "@kowhai/reader-bridge";
import { CopyQuoteButton } from "../citations/CopyQuoteButton";
import { annotationColorFor, describeAnnotation } from "../shell/annotation-view";
import { AnnotationItem, Button, IconButton, Tag } from "../ui";
import { annotationSwatches } from "./reader-store";

interface AnnotationListProps {
  readonly annotations: readonly StoredAnnotation[];
  readonly needsRelocation: ReadonlySet<string>;
  readonly notFound: ReadonlySet<string>;
  readonly authorNameOf: (authorId: string) => string;
  readonly onRecolor: (id: string, color: string) => void;
  readonly onComment: (id: string, comment: string) => void;
  readonly onShow: (id: string) => void;
  readonly onRelocate: (id: string) => void;
  readonly onQuote: ((annotation: StoredAnnotation) => void) | null;
  readonly onAsk: (annotation: StoredAnnotation) => void;
  readonly onRemove: (id: string) => void;
}

export function AnnotationList({ annotations, needsRelocation, notFound, authorNameOf, onRecolor, onComment, onShow, onRelocate, onQuote, onAsk, onRemove }: AnnotationListProps) {
  if (annotations.length === 0) {
    return <p className="panel-empty">在左邊的論文上選取文字，就會在這裡出現標註。</p>;
  }
  return (
    <ul className="annotation-list" data-testid="annotation-events">
      {annotations.map((annotation) => {
        const view = describeAnnotation({ type: annotation.kind, pageLabel: String(annotation.page + 1), text: annotation.kind === "text" ? annotation.comment : (annotation.quote?.exact ?? "") });
        const lost = needsRelocation.has(annotation.id);
        const missing = lost && notFound.has(annotation.id);
        return (
          <li
            key={annotation.id}
            data-testid="annotation-event"
            data-id={annotation.id}
            data-type={annotation.kind}
            data-page={String(annotation.page + 1)}
            data-color={annotation.color}
            data-relocate={missing ? "missing" : lost ? "yes" : "no"}
          >
            <AnnotationItem
              color={annotationColorFor(annotation.color)}
              reader="person"
              author={authorNameOf(annotation.authorId)}
              page={`${view.kind} · ${view.page}`}
              quote={view.quote}
              {...(lost ? { status: <Tag tone="danger">{missing ? "找不到這段文字" : "需重新定位"}</Tag> } : {})}
            />
            <div className="annotation-actions">
              <IconButton
                icon="goTo"
                label={`前往${view.page}的這個標註`}
                data-testid="annotation-go"
                onClick={() => {
                  onShow(annotation.id);
                }}
              />
              <IconButton
                icon="quote"
                label="引用到筆記"
                disabled={onQuote === null}
                data-testid="annotation-quote"
                onClick={() => {
                  onQuote?.(annotation);
                }}
              />
              <CopyQuoteButton annotationId={annotation.id} disabled={(annotation.quote?.exact.trim() ?? "") === ""} />
              <IconButton
                icon="ask"
                label="問 Claude 這段文字"
                disabled={(annotation.quote?.exact ?? "") === ""}
                data-testid="annotation-ask"
                onClick={() => {
                  onAsk(annotation);
                }}
              />
              {lost && !missing ? (
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="annotation-relocate"
                  aria-label="用文字在論文裡重新找到這個標註"
                  onClick={() => {
                    onRelocate(annotation.id);
                  }}
                >
                  重新定位
                </Button>
              ) : null}
              {annotationSwatches.map((swatch) => (
                <button
                  key={swatch.color}
                  type="button"
                  className="annotation-swatch"
                  data-testid="annotation-color"
                  data-color={swatch.color}
                  aria-label={`改成${swatch.label}`}
                  aria-pressed={swatch.color === annotation.color}
                  style={{ backgroundColor: swatch.color }}
                  onClick={() => {
                    onRecolor(annotation.id, swatch.color);
                  }}
                />
              ))}
              <IconButton
                icon="trash"
                tone="danger"
                label="刪除這個標註"
                className="annotation-delete"
                data-testid="annotation-delete"
                onClick={() => {
                  onRemove(annotation.id);
                }}
              />
            </div>
            <label className="annotation-comment">
              <span className="visually-hidden">註解</span>
              <textarea
                key={`${annotation.id}-${annotation.comment}`}
                data-testid="annotation-comment"
                rows={2}
                placeholder={annotation.kind === "text" ? "文字框的文字…" : "寫註解…"}
                defaultValue={annotation.comment}
                onBlur={(event) => {
                  const comment = event.currentTarget.value.trim();
                  if (comment !== annotation.comment) {
                    onComment(annotation.id, comment);
                  }
                }}
              />
            </label>
          </li>
        );
      })}
    </ul>
  );
}
