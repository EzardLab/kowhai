import { useEffect, useEffectEvent, useState, useSyncExternalStore, type RefObject } from "react";
import type { Toast, ToastStore } from "../shell/toast";

export interface ShownToast {
  readonly toast: Toast | null;
  readonly hold: (held: boolean) => void;
}

export function useToast(store: ToastStore, box: RefObject<HTMLElement | null>, onEscape: () => void): ShownToast {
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
    const element = box.current;
    if (element === null) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        escape();
      }
    };
    element.addEventListener("keydown", onKey);
    return () => {
      element.removeEventListener("keydown", onKey);
    };
  }, [box, toast]);
  return { toast, hold: setHeld };
}
