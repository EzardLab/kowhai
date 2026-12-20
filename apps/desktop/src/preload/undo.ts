import { ipcRenderer, type IpcRendererEvent } from "electron";
import { isUndoState, undoChannels, type UndoBridge, type UndoState } from "../shared/undo";

async function invoke(channel: string): Promise<UndoState> {
  const value: unknown = await ipcRenderer.invoke(channel);
  if (!isUndoState(value)) {
    throw new Error(`Main returned an unexpected answer for ${channel}`);
  }
  return value;
}

export const undo: UndoBridge = {
  undo: () => invoke(undoChannels.undo),
  redo: () => invoke(undoChannels.redo),
  state: () => invoke(undoChannels.state),
  onChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, state: unknown): void => {
      if (isUndoState(state)) {
        listener(state);
      }
    };
    ipcRenderer.on(undoChannels.changed, handler);
    return () => {
      ipcRenderer.off(undoChannels.changed, handler);
    };
  },
};
