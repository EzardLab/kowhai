export interface ToastAction {
  readonly label: string;
  readonly testId: string;
  readonly run: () => void;
}

export interface ToastRequest {
  readonly message: string;
  readonly action?: ToastAction;
  readonly shownMs?: number;
}

export interface Toast extends ToastRequest {
  readonly id: number;
  readonly shownMs: number;
}

export interface ToastStore {
  readonly show: (request: ToastRequest) => number;
  readonly dismiss: (id: number) => void;
  readonly current: () => Toast | null;
  readonly subscribe: (listener: () => void) => () => void;
}

export const toastShownMs = 8_000;

export function escapeClosesToast(event: Pick<KeyboardEvent, "key" | "defaultPrevented" | "isComposing">): boolean {
  return event.key === "Escape" && !event.defaultPrevented && !event.isComposing;
}

export function createToastStore(): ToastStore {
  let shown: Toast | null = null;
  let lastId = 0;
  const listeners = new Set<() => void>();
  const tell = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    show: (request) => {
      lastId += 1;
      shown = { ...request, id: lastId, shownMs: request.shownMs ?? toastShownMs };
      tell();
      return lastId;
    },
    dismiss: (id) => {
      if (shown?.id === id) {
        shown = null;
        tell();
      }
    },
    current: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const toasts = createToastStore();
