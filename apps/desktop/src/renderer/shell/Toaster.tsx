import type { KeyboardEvent } from "react";
import { useToast } from "../hooks/use-toast";
import { Button, IconButton } from "../ui";
import { toasts, type ToastStore } from "./toast";
import "./toast.css";

export function Toaster({ store = toasts }: { readonly store?: ToastStore }) {
  const { toast, hold } = useToast(store);
  const close = (): void => {
    if (toast !== null) {
      store.dismiss(toast.id);
    }
    hold(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };
  return (
    <div className="toast-region" role="status" aria-live="polite" data-testid="toast-region">
      {toast === null ? null : (
        <div
          key={toast.id}
          className="toast"
          data-testid="toast"
          onPointerEnter={() => {
            hold(true);
          }}
          onPointerLeave={() => {
            hold(false);
          }}
          onFocus={() => {
            hold(true);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              hold(false);
            }
          }}
          onKeyDown={onKeyDown}
        >
          <span className="toast-message" data-testid="toast-message">
            {toast.message}
          </span>
          {toast.action === undefined ? null : (
            <Button
              variant="quiet"
              size="sm"
              className="toast-action"
              data-testid={toast.action.testId}
              onClick={() => {
                toast.action?.run();
                close();
              }}
            >
              {toast.action.label}
            </Button>
          )}
          <IconButton icon="close" label="關閉提示" hint="Esc" data-testid="toast-close" onClick={close} />
        </div>
      )}
    </div>
  );
}
