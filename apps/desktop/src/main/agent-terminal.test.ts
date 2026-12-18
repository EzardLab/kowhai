import { describe, expect, it } from "vitest";
import type { TerminalEvent } from "../shared/agent-terminal";
import { AgentTerminals, type TerminalProcess } from "./agent-terminal";

const first = "3f0c2a52-6a52-4f0e-9d4e-0c4d7a9f1b11";
const second = "3f0c2a52-6a52-4f0e-9d4e-0c4d7a9f1b22";

class FakeProcess implements TerminalProcess {
  readonly written: string[] = [];
  readonly sizes: string[] = [];
  killed = 0;
  say: (text: string) => void = () => undefined;
  private readonly exits: ((code: number) => void)[] = [];
  onData(listener: (text: string) => void): void {
    this.say = listener;
  }
  onExit(listener: (code: number) => void): void {
    this.exits.push(listener);
  }
  end(code: number): void {
    for (const exit of this.exits) {
      exit(code);
    }
  }
  write(text: string): void {
    this.written.push(text);
  }
  resize(cols: number, rows: number): void {
    this.sizes.push(`${cols}x${rows}`);
  }
  kill(): void {
    this.killed += 1;
  }
}

function setup() {
  const started: FakeProcess[] = [];
  const events: TerminalEvent[] = [];
  const terminals = new AgentTerminals(() => {
    const process = new FakeProcess();
    started.push(process);
    return { ok: true, process };
  });
  const open = (owner: number, id: string) =>
    terminals.open(owner, { id, agent: "claude", cols: 80, rows: 24 }, (event) => {
      events.push(event);
    });
  const processAt = (index: number): FakeProcess => {
    const process = started[index];
    if (process === undefined) {
      throw new Error(`No process ${index}`);
    }
    return process;
  };
  return { terminals, events, open, processAt, started };
}

describe("AgentTerminals", () => {
  it("passes output, typing, size and exit between the window and the agent", () => {
    const { terminals, events, open, processAt } = setup();
    expect(open(1, first)).toEqual({ ok: true });
    processAt(0).say("hello");
    terminals.write(1, first, "hi\r");
    terminals.resize(1, first, { cols: 60, rows: 20 });
    processAt(0).end(3);
    expect(processAt(0).written).toEqual(["hi\r"]);
    expect(processAt(0).sizes).toEqual(["60x20"]);
    expect(events).toEqual([{ kind: "data", id: first, data: "hello" }, { kind: "exit", id: first, exitCode: 3 }]);
  });

  it("ignores typing and size changes after the agent has ended", () => {
    const { terminals, open, processAt } = setup();
    open(1, first);
    processAt(0).end(0);
    terminals.write(1, first, "late");
    terminals.resize(1, first, { cols: 60, rows: 20 });
    expect(processAt(0).written).toEqual([]);
    expect(processAt(0).sizes).toEqual([]);
  });

  it("refuses a second terminal with the same id", () => {
    const { open, started } = setup();
    open(1, first);
    expect(open(1, first).ok).toBe(false);
    expect(started).toHaveLength(1);
  });

  it("does not let one window type into or close another window's terminal", () => {
    const { terminals, open, processAt } = setup();
    open(1, first);
    terminals.write(2, first, "x");
    terminals.close(2, first);
    expect(processAt(0).written).toEqual([]);
    expect(processAt(0).killed).toBe(0);
  });

  it("stops the agent and sends nothing more when a tab closes", () => {
    const { terminals, events, open, processAt } = setup();
    open(1, first);
    terminals.close(1, first);
    processAt(0).say("late");
    processAt(0).end(1);
    expect(processAt(0).killed).toBe(1);
    expect(events).toEqual([]);
  });

  it("stops a window's agents when the window goes, and every agent on quit", async () => {
    const { terminals, open, processAt } = setup();
    open(1, first);
    open(2, second);
    terminals.closeOwner(1);
    expect([processAt(0).killed, processAt(1).killed]).toEqual([1, 0]);
    await terminals.closeAll(1);
    expect([processAt(0).killed, processAt(1).killed]).toEqual([1, 1]);
  });

  it("waits on quit until every agent has ended, also one whose tab closed just before", async () => {
    const { terminals, open, processAt } = setup();
    open(1, first);
    open(1, second);
    terminals.close(1, first);
    let done = false;
    const closing = terminals.closeAll(60_000).then(() => {
      done = true;
    });
    processAt(1).end(0);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect([done, terminals.anyRunning]).toEqual([false, true]);
    processAt(0).end(0);
    await closing;
    expect(terminals.anyRunning).toBe(false);
  });

  it("stops waiting on quit for an agent that will not end", async () => {
    const { terminals, open } = setup();
    open(1, first);
    await terminals.closeAll(10);
    expect(terminals.anyRunning).toBe(true);
  });

  it("returns the reason when the agent cannot start", () => {
    const terminals = new AgentTerminals(() => ({ ok: false, message: "找不到 Codex" }));
    expect(terminals.open(1, { id: first, agent: "codex", cols: 80, rows: 24 }, () => undefined)).toEqual({ ok: false, message: "找不到 Codex" });
  });
});
