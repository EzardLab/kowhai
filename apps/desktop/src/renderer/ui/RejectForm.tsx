import { useState } from "react";
import { Button } from "./Button";

export interface RejectFormProps {
  readonly testId: string;
  readonly reasons: readonly string[];
  readonly placeholder: string;
  readonly optional?: boolean;
  readonly busy: boolean;
  readonly onReject: (reason: string) => void;
  readonly onCancel: () => void;
}

export function RejectForm({ testId, reasons, placeholder, optional = false, busy, onReject, onCancel }: RejectFormProps) {
  const [reason, setReason] = useState("");
  const blocked = busy || (!optional && reason.trim() === "");
  return (
    <form
      className="k-reject-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) {
          onReject(reason);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onCancel();
        }
      }}
    >
      <span className="k-reject-label">{optional ? "退回原因（可不填）" : "退回原因"}</span>
      {reasons.map((each) => (
        <button
          key={each}
          type="button"
          className="k-reject-quick"
          data-testid={`${testId}-quick`}
          title={`用這個原因退回：${each}`}
          disabled={busy}
          onClick={() => {
            onReject(each);
          }}
        >
          {each}
        </button>
      ))}
      <input
        className="k-field-input k-reject-input"
        aria-label="其他退回原因"
        data-testid={`${testId}-reason`}
        value={reason}
        placeholder={placeholder}
        autoFocus
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <Button variant="danger" size="sm" type="submit" data-testid={`${testId}-save`} disabled={blocked}>
        退回
      </Button>
      <Button variant="quiet" size="sm" onClick={onCancel}>
        取消
      </Button>
    </form>
  );
}
