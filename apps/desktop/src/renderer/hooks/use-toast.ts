import { useEffect, useState, useSyncExternalStore } from "react";
import type { Toast, ToastStore } from "../shell/toast";

export interface ShownToast {
  readonly toast: Toast | null;
  readonly hold: (held: boolean) => void;
}

export function useToast(store: ToastStore): ShownToast {
  const toast = useSyncExternalStore(store.subscribe, store.current);
  const [held, setHeld] = useState(false);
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
  return { toast, hold: setHeld };
}
