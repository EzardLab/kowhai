export interface PendingStore<T extends object> {
  readonly request: (value: T) => void;
  readonly pending: () => T | null;
  readonly settle: (value: T) => void;
  readonly drop: () => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createPendingStore<T extends object>(): PendingStore<T> {
  const state: { pending: T | null } = { pending: null };
  const listeners = new Set<() => void>();
  const set = (next: T | null) => {
    state.pending = next;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    request: (value) => {
      set({ ...value });
    },
    pending: () => state.pending,
    settle: (value) => {
      if (state.pending === value) {
        set(null);
      }
    },
    drop: () => {
      set(null);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
