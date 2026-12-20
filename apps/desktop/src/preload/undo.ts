import { ipcRenderer, type IpcRendererEvent } from "electron";
import { isUndoRun, isUndoState, undoChannels, type UndoBridge, type UndoRun, type UndoState } from "../shared/undo";

async function state(): Promise<UndoState> {
  const value: unknown = await ipcRenderer.invoke(undoChannels.state);
  if (!isUndoState(value)) {
    throw new Error(`Main returned an unexpected answer for ${undoChannels.state}`);
  }
  return value;
}

async function run(channel: string, step: number | undefined): Promise<UndoRun> {
  const value: unknown = await ipcRenderer.invoke(channel, step);
  if (!isUndoRun(value)) {
    throw new Error(`Main returned an unexpected answer for ${channel}`);
  }
  return value;
}

export const undo: UndoBridge = {
  undo: (step) => run(undoChannels.undo, step),
  redo: (step) => run(undoChannels.redo, step),
  state,
  onChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, value: unknown): void => {
      if (isUndoState(value)) {
        listener(value);
      }
    };
    ipcRenderer.on(undoChannels.changed, handler);
    return () => {
      ipcRenderer.off(undoChannels.changed, handler);
    };
  },
};
