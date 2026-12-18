import { ipcRenderer, type IpcRendererEvent } from "electron";
import { agentTerminalChannels, isOpenTerminalResult, isTerminalEvent, type AgentTerminalBridge } from "../shared/agent-terminal";

export const agentTerminal: AgentTerminalBridge = {
  open: async (request) => {
    const value: unknown = await ipcRenderer.invoke(agentTerminalChannels.open, request);
    if (!isOpenTerminalResult(value)) {
      throw new Error("Main returned an unexpected terminal result");
    }
    return value;
  },
  write: (id, data) => {
    ipcRenderer.send(agentTerminalChannels.write, id, data);
  },
  resize: (id, size) => {
    ipcRenderer.send(agentTerminalChannels.resize, id, size);
  },
  close: (id) => {
    ipcRenderer.send(agentTerminalChannels.close, id);
  },
  onEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, value: unknown): void => {
      if (isTerminalEvent(value)) {
        listener(value);
      }
    };
    ipcRenderer.on(agentTerminalChannels.event, handler);
    return () => {
      ipcRenderer.off(agentTerminalChannels.event, handler);
    };
  },
};
