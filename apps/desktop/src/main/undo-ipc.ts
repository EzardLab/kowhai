import { rm } from "node:fs/promises";
import { listPapers } from "@kowhai/core";
import { undoChannels, type UndoState } from "../shared/undo";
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
    fileInUse: (sha256) => listPapers(host.library).some((paper) => paper.sha256 === sha256),
    removeFile: (sha256) => rm(host.paperFiles.pathOf(sha256), { force: true }),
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

export function serveUndo(ipc: IpcHandle, history: UndoHistory, send: (channel: string, state: UndoState) => void): () => void {
  ipc.handle(undoChannels.undo, () => history.undo());
  ipc.handle(undoChannels.redo, () => history.redo());
  ipc.handle(undoChannels.state, () => history.state);
  return history.onChange((state) => {
    send(undoChannels.changed, state);
  });
}
