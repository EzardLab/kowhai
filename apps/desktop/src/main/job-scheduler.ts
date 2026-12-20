import type { TaskKind } from "../shared/tasks";

export const maxRunningJobs = 3;

export interface JobRequest<R> {
  readonly kind: TaskKind;
  readonly key: string;
  readonly subject: string;
  readonly paperId?: string;
  readonly run: (signal: AbortSignal, onJobStarted: (jobId: string) => void) => Promise<R>;
  readonly stopped: () => R;
}

export interface ScheduledJob<R> {
  readonly id: string;
  readonly result: Promise<R>;
  readonly started: Promise<string | undefined>;
  readonly joined: boolean;
}

export type ActiveJobState = "queued" | "running";

export interface ActiveJob {
  readonly id: string;
  readonly kind: TaskKind;
  readonly subject: string;
  readonly paperId?: string;
  readonly queuedAt: string;
  readonly state: ActiveJobState;
  readonly place?: number;
  readonly jobId?: string;
}

export interface JobLane<R> {
  readonly submit: (request: JobRequest<R>) => ScheduledJob<R>;
}

export interface JobSchedulerOptions {
  readonly limit?: number;
  readonly now?: () => string;
}

interface Entry {
  readonly id: string;
  readonly kind: TaskKind;
  readonly subject: string;
  readonly paperId: string | undefined;
  readonly queuedAt: string;
  readonly controller: AbortController;
  state: ActiveJobState;
  jobId: string | undefined;
  readonly start: () => Promise<() => void>;
  readonly drop: () => void;
}

export class JobScheduler {
  private readonly queue: Entry[] = [];
  private readonly running: Entry[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly limit: number;
  private readonly now: () => string;
  private count = 0;

  constructor(options: JobSchedulerOptions = {}) {
    this.limit = Math.max(1, options.limit ?? maxRunningJobs);
    this.now = options.now ?? (() => new Date().toISOString());
  }

  lane<R>(): JobLane<R> {
    const live = new Map<string, ScheduledJob<R>>();
    return {
      submit: (request) => {
        const existing = live.get(request.key);
        if (existing !== undefined) {
          return { ...existing, joined: true };
        }
        const job = this.add(request);
        live.set(request.key, job);
        const forget = (): void => {
          if (live.get(request.key) === job) {
            live.delete(request.key);
          }
        };
        job.result.then(forget, forget);
        return job;
      },
    };
  }

  get active(): readonly ActiveJob[] {
    return [...this.running, ...this.queue].map((entry) => {
      const place = this.place(entry.id);
      return {
        id: entry.id,
        kind: entry.kind,
        subject: entry.subject,
        queuedAt: entry.queuedAt,
        state: entry.state,
        ...(entry.paperId === undefined ? {} : { paperId: entry.paperId }),
        ...(place === undefined ? {} : { place }),
        ...(entry.jobId === undefined ? {} : { jobId: entry.jobId }),
      };
    });
  }

  get runningJobs(): readonly string[] {
    return this.running.flatMap((entry) => (entry.jobId === undefined ? [] : [entry.jobId]));
  }

  place(id: string): number | undefined {
    const index = this.queue.findIndex((entry) => entry.id === id);
    return index === -1 ? undefined : index + 1;
  }

  cancel(id: string): boolean {
    const queued = this.queue.findIndex((entry) => entry.id === id);
    const waiting = this.queue[queued];
    if (waiting !== undefined) {
      this.queue.splice(queued, 1);
      waiting.drop();
      this.changed();
      return true;
    }
    const running = this.running.find((entry) => entry.id === id || entry.jobId === id);
    if (running === undefined || running.controller.signal.aborted) {
      return false;
    }
    running.controller.abort();
    return true;
  }

  cancelKind(kind: TaskKind): boolean {
    const ids = [...this.queue, ...this.running].filter((entry) => entry.kind === kind).map((entry) => entry.id);
    return ids.map((id) => this.cancel(id)).some(Boolean);
  }

  cancelAll(): void {
    for (const entry of [...this.queue, ...this.running]) {
      this.cancel(entry.id);
    }
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private add<R>(request: JobRequest<R>): ScheduledJob<R> {
    this.count += 1;
    const id = `queued-${String(this.count)}`;
    const controller = new AbortController();
    let settle: (value: R) => void = () => undefined;
    let fail: (reason: unknown) => void = () => undefined;
    let announce: (jobId: string | undefined) => void = () => undefined;
    const result = new Promise<R>((resolve, reject) => {
      settle = resolve;
      fail = reject;
    });
    const started = new Promise<string | undefined>((resolve) => {
      announce = resolve;
    });
    const entry: Entry = {
      id,
      kind: request.kind,
      subject: request.subject,
      paperId: request.paperId,
      queuedAt: this.now(),
      controller,
      state: "queued",
      jobId: undefined,
      start: async () => {
        try {
          const value = await request.run(controller.signal, (jobId) => {
            entry.jobId = jobId;
            announce(jobId);
            this.changed();
          });
          return () => {
            announce(undefined);
            settle(value);
          };
        } catch (error) {
          return () => {
            announce(undefined);
            fail(error);
          };
        }
      },
      drop: () => {
        announce(undefined);
        settle(request.stopped());
      },
    };
    this.queue.push(entry);
    this.pump();
    this.changed();
    return { id, result, started, joined: false };
  }

  private pump(): void {
    while (this.running.length < this.limit) {
      const entry = this.queue.shift();
      if (entry === undefined) {
        return;
      }
      entry.state = "running";
      this.running.push(entry);
      void entry.start().then((finish) => {
        this.running.splice(this.running.indexOf(entry), 1);
        this.pump();
        this.changed();
        finish();
      });
    }
  }

  private changed(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
