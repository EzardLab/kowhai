import { Button } from "../ui";

export interface ClaimEditFormProps {
  readonly testId: string;
  readonly text: string;
  readonly busy: boolean;
  readonly onChange: (text: string) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

export function ClaimEditForm({ testId, text, busy, onChange, onSave, onCancel }: ClaimEditFormProps) {
  return (
    <div className="review-edit">
      <textarea
        className="k-field-input review-textarea"
        aria-label="改寫論點"
        data-testid={`${testId}-text`}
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
      <Button variant="primary" size="sm" data-testid={`${testId}-save`} disabled={busy || text.trim() === ""} onClick={onSave}>
        改好並確認
      </Button>
      <Button variant="quiet" size="sm" onClick={onCancel}>
        取消
      </Button>
    </div>
  );
}
