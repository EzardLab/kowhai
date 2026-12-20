import { parsePdfWorkerReply } from "./boundaries/pdf-worker-messages";
import { maxPdfBytes, screenPdfBytes, type PdfParseError, type PdfTask, type PdfTitleMetadata, type PdfWorkerAnswer, type PdfWorkerRequest } from "./pdf-worker-protocol";

export interface PdfWorkerChild {
  send(request: PdfWorkerRequest): void;
  onMessage(listener: (message: unknown) => void): void;
  onExit(listener: (code: number) => void): void;
  memoryBytes(): number | undefined;
  kill(): void;
}

export type SpawnPdfWorker = () => PdfWorkerChild;

export interface PdfParseLimits {
  readonly maxBytes: number;
  readonly timeoutMs: number;
  readonly maxMemoryBytes: number;
  readonly memoryCheckMs: number;
  readonly idleMs: number;
}

const megabyte = 1024 * 1024;

export const defaultPdfParseLimits: PdfParseLimits = {
  maxBytes: maxPdfBytes,
  timeoutMs: 30_000,
  maxMemoryBytes: 1536 * megabyte,
  memoryCheckMs: 500,
  idleMs: 30_000,
};

export interface PdfPagesAndMetadata {
  readonly pages: readonly string[];
  readonly metadata: PdfTitleMetadata;
}

export type PdfParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: PdfParseError };

type Outcome = PdfWorkerAnswer | { readonly ok: false; readonly error: PdfParseError };

interface Pending {
  readonly id: number;
  readonly task: PdfTask;
  readonly settle: (outcome: Outcome) => void;
}

interface Running {
  readonly child: PdfWorkerChild;
  pending: Pending | undefined;
  idle: ReturnType<typeof setTimeout> | undefined;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function crashed(message: string): Outcome {
  return { ok: false, error: { kind: "crashed", message } };
}

function ownBuffer(bytes: Uint8Array): Uint8Array {
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
}

export class PdfParseClient {
  readonly #spawn: SpawnPdfWorker;
  readonly #limits: PdfParseLimits;
  #running: Running | undefined;
  #queue: Promise<unknown> = Promise.resolve();
  #nextId = 1;

  constructor(spawn: SpawnPdfWorker, limits: PdfParseLimits = defaultPdfParseLimits) {
    this.#spawn = spawn;
    this.#limits = limits;
  }

  async pages(bytes: Uint8Array): Promise<PdfParseResult<readonly string[]>> {
    const outcome = await this.#parse("pages", bytes);
    if (!outcome.ok) {
      return outcome;
    }
    return outcome.task === "pages" ? { ok: true, value: outcome.pages } : crashedResult();
  }

  async pagesAndMetadata(bytes: Uint8Array): Promise<PdfParseResult<PdfPagesAndMetadata>> {
    const outcome = await this.#parse("metadata", bytes);
    if (!outcome.ok) {
      return outcome;
    }
    return outcome.task === "metadata" ? { ok: true, value: { pages: outcome.pages, metadata: outcome.metadata } } : crashedResult();
  }

  async count(bytes: Uint8Array): Promise<PdfParseResult<number | undefined>> {
    const outcome = await this.#parse("count", bytes);
    if (!outcome.ok) {
      return outcome;
    }
    return outcome.task === "count" ? { ok: true, value: outcome.pages } : crashedResult();
  }

  close(): void {
    const running = this.#running;
    if (running !== undefined) {
      this.#fail(running, { kind: "crashed", message: "Kowhai is closing" });
    }
  }

  #parse(task: PdfTask, bytes: Uint8Array): Promise<Outcome> {
    const refused = screenPdfBytes(bytes, this.#limits.maxBytes);
    if (refused !== undefined) {
      return Promise.resolve({ ok: false, error: refused });
    }
    const turn = this.#queue.then(() => this.#ask(task, bytes));
    this.#queue = turn;
    return turn;
  }

  #ask(task: PdfTask, bytes: Uint8Array): Promise<Outcome> {
    return new Promise((resolve) => {
      let running: Running;
      try {
        running = this.#start();
      } catch (error) {
        resolve(crashed(describe(error)));
        return;
      }
      const id = this.#nextId;
      this.#nextId += 1;
      const { timeoutMs, maxMemoryBytes, memoryCheckMs } = this.#limits;
      const timer = setTimeout(() => {
        this.#fail(running, { kind: "timed-out", seconds: Math.round(timeoutMs / 1000) });
      }, timeoutMs);
      const watch = setInterval(() => {
        const used = running.child.memoryBytes();
        if (used !== undefined && used > maxMemoryBytes) {
          this.#fail(running, { kind: "out-of-memory", megabytes: Math.round(maxMemoryBytes / megabyte) });
        }
      }, memoryCheckMs);
      running.pending = {
        id,
        task,
        settle: (outcome) => {
          clearTimeout(timer);
          clearInterval(watch);
          running.pending = undefined;
          resolve(outcome);
        },
      };
      try {
        running.child.send({ id, task, bytes: ownBuffer(bytes) });
      } catch (error) {
        this.#fail(running, { kind: "crashed", message: describe(error) });
      }
    });
  }

  #start(): Running {
    const current = this.#running;
    if (current !== undefined) {
      clearTimeout(current.idle);
      current.idle = undefined;
      return current;
    }
    const running: Running = { child: this.#spawn(), pending: undefined, idle: undefined };
    running.child.onMessage((message) => {
      this.#receive(running, message);
    });
    running.child.onExit((code) => {
      this.#exited(running, code);
    });
    this.#running = running;
    return running;
  }

  #receive(running: Running, message: unknown): void {
    const pending = running.pending;
    const reply = pending === undefined ? undefined : parsePdfWorkerReply(message, pending.task);
    if (pending === undefined || reply?.id !== pending.id) {
      this.#fail(running, { kind: "crashed", message: "The PDF reader sent an answer Kowhai did not ask for" });
      return;
    }
    pending.settle(reply.answer);
    running.idle = setTimeout(() => {
      this.#stop(running);
    }, this.#limits.idleMs);
  }

  #exited(running: Running, code: number): void {
    if (this.#running === running) {
      this.#running = undefined;
    }
    clearTimeout(running.idle);
    running.pending?.settle(crashed(`The PDF reader stopped (exit code ${String(code)})`));
  }

  #fail(running: Running, error: PdfParseError): void {
    running.pending?.settle({ ok: false, error });
    this.#stop(running);
  }

  #stop(running: Running): void {
    if (this.#running === running) {
      this.#running = undefined;
    }
    clearTimeout(running.idle);
    running.child.kill();
  }
}

function crashedResult(): { readonly ok: false; readonly error: PdfParseError } {
  return { ok: false, error: { kind: "crashed", message: "The PDF reader answered a different question" } };
}
