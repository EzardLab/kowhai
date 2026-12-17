export interface ReaderJump {
  readonly paperId: string;
  readonly paperTitle: string;
  readonly annotationId?: string;
  readonly page: number;
}

export interface JumpStore {
  readonly request: (jump: ReaderJump) => void;
  readonly pending: () => ReaderJump | null;
  readonly settle: (jump: ReaderJump) => void;
  readonly drop: () => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createJumpStore(): JumpStore {
  const state: { pending: ReaderJump | null } = { pending: null };
  const listeners = new Set<() => void>();
  const set = (next: ReaderJump | null) => {
    state.pending = next;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    request: (jump) => {
      set({ ...jump });
    },
    pending: () => state.pending,
    settle: (jump) => {
      if (state.pending === jump) {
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

export const readerJumps: JumpStore = createJumpStore();

export function jumpFits(jump: ReaderJump | null, paperId: string | undefined): jump is ReaderJump {
  return jump !== null && paperId !== undefined && jump.paperId === paperId;
}
