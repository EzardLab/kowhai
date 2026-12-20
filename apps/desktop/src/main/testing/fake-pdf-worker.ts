import type { PdfWorkerChild } from "../pdf-parse-client";
import { answerPdfRequest } from "../pdf-worker-handler";
import type { PdfWorkerRequest } from "../pdf-worker-protocol";

type Behaviour = (request: PdfWorkerRequest, worker: FakePdfWorker) => void;

export class FakePdfWorker implements PdfWorkerChild {
  readonly sent: PdfWorkerRequest[] = [];
  killed = false;
  memory: number | undefined = undefined;
  readonly #behave: Behaviour;
  #messageListener: ((message: unknown) => void) | undefined;
  #exitListener: ((code: number) => void) | undefined;

  constructor(behave: Behaviour) {
    this.#behave = behave;
  }

  send(request: PdfWorkerRequest): void {
    this.sent.push(request);
    this.#behave(request, this);
  }

  onMessage(listener: (message: unknown) => void): void {
    this.#messageListener = listener;
  }

  onExit(listener: (code: number) => void): void {
    this.#exitListener = listener;
  }

  memoryBytes(): number | undefined {
    return this.memory;
  }

  kill(): void {
    if (this.killed) {
      return;
    }
    this.killed = true;
    queueMicrotask(() => {
      this.exit(-1);
    });
  }

  reply(message: unknown): void {
    this.#messageListener?.(message);
  }

  exit(code: number): void {
    this.#exitListener?.(code);
  }
}

export function inProcessPdfWorker(): FakePdfWorker {
  return new FakePdfWorker((request, worker) => {
    void answerPdfRequest(request).then((answer) => {
      worker.reply({ id: request.id, answer });
    });
  });
}

export function silentPdfWorker(): FakePdfWorker {
  return new FakePdfWorker(() => undefined);
}

export class FakeWorkers {
  readonly spawned: FakePdfWorker[] = [];
  readonly #make: () => FakePdfWorker;

  constructor(make: () => FakePdfWorker) {
    this.#make = make;
  }

  readonly spawn = (): FakePdfWorker => {
    const worker = this.#make();
    this.spawned.push(worker);
    return worker;
  };
}
