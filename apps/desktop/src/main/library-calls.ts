import { ipcChannels, type LibraryChange } from "../shared/bridge";
import type { LibraryHost } from "./library-host";

export interface PersonWrites {
  readonly write: <Output>(channel: string, input: unknown, host: LibraryHost, run: (acting: LibraryHost) => Output | Promise<Output>) => Output | Promise<Output>;
}

export interface IpcHandle {
  readonly handle: (channel: string, listener: (event: unknown, input: unknown) => unknown) => void;
  readonly person?: PersonWrites;
}

export interface LibraryCall<Input, Output> {
  readonly channel: string;
  readonly parse: (input: unknown) => Input | undefined;
  readonly run: (host: LibraryHost, input: Input) => Output | Promise<Output>;
}

export function serveLibraryCall<Input, Output>(ipc: IpcHandle, host: LibraryHost, call: LibraryCall<Input, Output>): void {
  ipc.handle(call.channel, (_event, raw) => {
    const input = call.parse(raw);
    if (input === undefined) {
      throw new TypeError(`Unexpected input for ${call.channel}`);
    }
    return ipc.person === undefined ? call.run(host, input) : ipc.person.write(call.channel, input, host, (acting) => call.run(acting, input));
  });
}

export function broadcastLibraryChanges(host: LibraryHost, send: (channel: string, change: LibraryChange) => void): () => void {
  return host.onChange((change) => {
    send(ipcChannels.libraryChanged, change);
  });
}
