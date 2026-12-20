export interface PaletteStore {
  readonly isOpen: () => boolean;
  readonly open: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createPaletteStore(): PaletteStore {
  const state = { open: false };
  const listeners = new Set<() => void>();
  const set = (open: boolean) => {
    if (state.open === open) {
      return;
    }
    state.open = open;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    isOpen: () => state.open,
    open: () => {
      set(true);
    },
    close: () => {
      set(false);
    },
    toggle: () => {
      set(!state.open);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const searchPalette: PaletteStore = createPaletteStore();
