import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { escapeClosesToast, type Toast, type ToastStore } from "../shell/toast";

export interface ShownToast {
  readonly toast: Toast | null;
  readonly hold: (held: boolean) => void;
}

export function useToast(store: ToastStore, onEscape: () => void): ShownToast {
  const toast = useSyncExternalStore(store.subscribe, store.current);
  const [held, setHeld] = useState(false);
  const escape = useEffectEvent(onEscape);
  useEffect(() => {
    if (toast === null || held) {
      return;
    }
    const timer = window.setTimeout(() => {
      store.dismiss(toast.id);
    }, toast.shownMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [store, toast, held]);
  useEffect(() => {
    if (toast === null) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (escapeClosesToast(event)) {
        escape();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [toast]);
  return { toast, hold: setHeld };
}
