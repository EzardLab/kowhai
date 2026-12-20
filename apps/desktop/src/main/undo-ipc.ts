import { parseStepId, undoChannels, type UndoState } from "../shared/undo";
import { actingAs } from "./boundaries/acting-host";
import type { IpcHandle } from "./library-calls";
import type { LibraryHost } from "./library-host";
import { UndoHistory } from "./undo-history";
import { papersImported, stepPlan } from "./undo-labels";

export function libraryUndoHistory(host: LibraryHost): UndoHistory {
  return new UndoHistory(host.library.doc, {
    now: () => Date.now(),
    later: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => {
        clearTimeout(timer);
      };
    },
    removeFile: async (sha256, savedAs) => {
      await host.removeUnusedPaperFile(sha256, savedAs);
    },
  });
}

export function personIpc(ipc: IpcHandle, history: UndoHistory): IpcHandle {
  return {
    handle: (channel, listener) => {
      ipc.handle(channel, listener);
    },
    person: {
      write: (channel, input, host, run) => {
        const plan = stepPlan(channel, input);
        return plan === undefined ? run(host) : history.record(plan, (origin) => run(actingAs(host, origin)), papersImported);
      },
    },
  };
}

function stepAsked(value: unknown): number | undefined {
  const step = parseStepId(value);
  if (step === null) {
    throw new TypeError("The undo step must be a positive whole number");
  }
  return step;
}

export function serveUndo(ipc: IpcHandle, history: UndoHistory, send: (channel: string, state: UndoState) => void): () => void {
  ipc.handle(undoChannels.undo, (_event, step) => history.undo(stepAsked(step)));
  ipc.handle(undoChannels.redo, (_event, step) => history.redo(stepAsked(step)));
  ipc.handle(undoChannels.state, () => history.state);
  return history.onChange((state) => {
    send(undoChannels.changed, state);
  });
}
