import type { IpcMain, IpcMainEvent, IpcMainInvokeEvent, WebContents } from "electron";
import { agentTerminalChannels, parseOpenTerminal, parseTerminalId, parseTerminalSize, type OpenTerminalResult } from "../shared/agent-terminal";
import type { AgentTerminals } from "./agent-terminal";

function fromMainFrame(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return event.senderFrame !== null && event.senderFrame === event.sender.mainFrame;
}

export function serveAgentTerminals(ipcMain: IpcMain, terminals: AgentTerminals): void {
  const watched = new WeakSet<WebContents>();

  function watch(sender: WebContents): void {
    if (watched.has(sender)) {
      return;
    }
    watched.add(sender);
    const owner = sender.id;
    const closeOwner = (): void => {
      terminals.closeOwner(owner);
    };
    sender.on("did-navigate", closeOwner);
    sender.on("render-process-gone", closeOwner);
    sender.once("destroyed", closeOwner);
  }

  ipcMain.handle(agentTerminalChannels.open, (event, input: unknown): OpenTerminalResult => {
    const request = parseOpenTerminal(input);
    if (request === undefined || !fromMainFrame(event)) {
      throw new TypeError("A terminal needs an id, claude or codex, and a size");
    }
    const { sender } = event;
    watch(sender);
    return terminals.open(sender.id, request, (output) => {
      if (!sender.isDestroyed()) {
        sender.send(agentTerminalChannels.event, output);
      }
    });
  });
  ipcMain.on(agentTerminalChannels.write, (event, idInput: unknown, data: unknown) => {
    const id = parseTerminalId(idInput);
    if (id !== undefined && typeof data === "string" && fromMainFrame(event)) {
      terminals.write(event.sender.id, id, data);
    }
  });
  ipcMain.on(agentTerminalChannels.resize, (event, idInput: unknown, sizeInput: unknown) => {
    const id = parseTerminalId(idInput);
    const size = parseTerminalSize(sizeInput);
    if (id !== undefined && size !== undefined && fromMainFrame(event)) {
      terminals.resize(event.sender.id, id, size);
    }
  });
  ipcMain.on(agentTerminalChannels.close, (event, idInput: unknown) => {
    const id = parseTerminalId(idInput);
    if (id !== undefined && fromMainFrame(event)) {
      terminals.close(event.sender.id, id);
    }
  });
}
