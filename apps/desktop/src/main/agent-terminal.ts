import type { AgentName, OpenTerminalRequest, OpenTerminalResult, TerminalEvent, TerminalSize } from "../shared/agent-terminal";

export interface TerminalProcess {
  readonly onData: (listener: (text: string) => void) => void;
  readonly onExit: (listener: (exitCode: number) => void) => void;
  readonly write: (text: string) => void;
  readonly resize: (cols: number, rows: number) => void;
  readonly kill: () => void;
}

export type StartedTerminal =
  | { readonly ok: true; readonly process: TerminalProcess }
  | { readonly ok: false; readonly message: string };

export type StartTerminal = (agent: AgentName, size: TerminalSize) => StartedTerminal;

interface OpenTerminal {
  readonly owner: number;
  readonly process: TerminalProcess;
}

export class AgentTerminals {
  private readonly terminals = new Map<string, OpenTerminal>();
  private readonly running = new Set<Promise<void>>();
  private readonly start: StartTerminal;

  constructor(start: StartTerminal) {
    this.start = start;
  }

  open(owner: number, request: OpenTerminalRequest, emit: (event: TerminalEvent) => void): OpenTerminalResult {
    const { id, agent, cols, rows } = request;
    if (this.terminals.has(id)) {
      return { ok: false, message: "這個對話已經開著。" };
    }
    const started = this.start(agent, { cols, rows });
    if (!started.ok) {
      return started;
    }
    const terminal: OpenTerminal = { owner, process: started.process };
    this.terminals.set(id, terminal);
    const ended = new Promise<void>((resolve) => {
      terminal.process.onExit(() => {
        this.running.delete(ended);
        resolve();
      });
    });
    this.running.add(ended);
    terminal.process.onData((data) => {
      if (this.terminals.get(id) === terminal) {
        emit({ kind: "data", id, data });
      }
    });
    terminal.process.onExit((exitCode) => {
      if (this.terminals.get(id) === terminal) {
        this.terminals.delete(id);
        emit({ kind: "exit", id, exitCode });
      }
    });
    return { ok: true };
  }

  write(owner: number, id: string, data: string): void {
    this.owned(owner, id)?.process.write(data);
  }

  resize(owner: number, id: string, { cols, rows }: TerminalSize): void {
    this.owned(owner, id)?.process.resize(cols, rows);
  }

  close(owner: number, id: string): void {
    const terminal = this.owned(owner, id);
    if (terminal !== undefined) {
      this.terminals.delete(id);
      terminal.process.kill();
    }
  }

  closeOwner(owner: number): void {
    for (const [id, terminal] of [...this.terminals]) {
      if (terminal.owner === owner) {
        this.close(owner, id);
      }
    }
  }

  get anyRunning(): boolean {
    return this.running.size > 0;
  }

  async closeAll(giveUpAfterMs: number): Promise<void> {
    for (const [id, terminal] of [...this.terminals]) {
      this.close(terminal.owner, id);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, giveUpAfterMs);
    });
    await Promise.race([Promise.all(this.running), gaveUp]);
    clearTimeout(timer);
  }

  private owned(owner: number, id: string): OpenTerminal | undefined {
    const terminal = this.terminals.get(id);
    return terminal?.owner === owner ? terminal : undefined;
  }
}
