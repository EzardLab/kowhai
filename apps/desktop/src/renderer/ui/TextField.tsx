import { useId, type InputHTMLAttributes } from "react";
import { classes } from "./classes";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
}

export function TextField({ label, hint, error, className, ...rest }: TextFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className={classes("k-field", error !== undefined && "k-field-invalid", className)}>
      <label className="k-field-label" htmlFor={id}>
        {label}
      </label>
      <input
        {...rest}
        id={id}
        className="k-field-input"
        aria-invalid={error !== undefined}
        aria-describedby={message === undefined ? undefined : messageId}
      />
      {message === undefined ? null : (
        <p id={messageId} className={error === undefined ? "k-field-hint" : "k-field-error"}>
          {message}
        </p>
      )}
    </div>
  );
}
