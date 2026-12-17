import type { SyncFailure, SyncResult } from "./library-sync";

export interface SchedulerTimers {
  readonly now: () => number;
  readonly after: (ms: number, run: () => void) => () => void;
}

export interface SyncSchedulerOptions {
  readonly sync: () => Promise<SyncResult>;
  readonly timers?: SchedulerTimers;
  readonly afterEditMs?: number;
  readonly intervalMs?: number;
  readonly firstRetryMs?: number;
  readonly longestRetryMs?: number;
  readonly longestOfflineRetryMs?: number;
}

export interface SyncSchedulerStatus {
  readonly running: boolean;
  readonly syncing: boolean;
  readonly lastSuccessAt: number | undefined;
  readonly lastFailure: SyncFailure | undefined;
  readonly failuresInARow: number;
  readonly nextSyncAt: number | undefined;
}

export const defaultSchedule = {
  afterEditMs: 3_000,
  intervalMs: 60_000,
  firstRetryMs: 5_000,
  longestRetryMs: 5 * 60_000,
  longestOfflineRetryMs: 30_000,
} as const;

const systemTimers: SchedulerTimers = {
  now: () => Date.now(),
  after: (ms, run) => {
    const handle = setTimeout(run, ms);
    return () => {
      clearTimeout(handle);
    };
  },
};

export class SyncScheduler {
  readonly #sync: () => Promise<SyncResult>;
  readonly #timers: SchedulerTimers;
  readonly #afterEditMs: number;
  readonly #intervalMs: number;
  readonly #firstRetryMs: number;
  readonly #longestRetryMs: number;
  readonly #longestOfflineRetryMs: number;
  readonly #listeners = new Set<(status: SyncSchedulerStatus) => void>();
  #running = false;
  #syncing: Promise<SyncResult> | undefined;
  #again = false;
  #cancelTimer: (() => void) | undefined;
  #nextSyncAt: number | undefined;
  #lastSuccessAt: number | undefined;
  #lastFailure: SyncFailure | undefined;
  #failuresInARow = 0;

  constructor(options: SyncSchedulerOptions) {
    this.#sync = options.sync;
    this.#timers = options.timers ?? systemTimers;
    this.#afterEditMs = options.afterEditMs ?? defaultSchedule.afterEditMs;
    this.#intervalMs = options.intervalMs ?? defaultSchedule.intervalMs;
    this.#firstRetryMs = options.firstRetryMs ?? defaultSchedule.firstRetryMs;
    this.#longestRetryMs = options.longestRetryMs ?? defaultSchedule.longestRetryMs;
    this.#longestOfflineRetryMs = options.longestOfflineRetryMs ?? defaultSchedule.longestOfflineRetryMs;
  }

  get status(): SyncSchedulerStatus {
    return {
      running: this.#running,
      syncing: this.#syncing !== undefined,
      lastSuccessAt: this.#lastSuccessAt,
      lastFailure: this.#lastFailure,
      failuresInARow: this.#failuresInARow,
      nextSyncAt: this.#nextSyncAt,
    };
  }

  onStatus(listener: (status: SyncSchedulerStatus) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  start(): void {
    if (this.#running) {
      return;
    }
    this.#running = true;
    this.#schedule(0);
  }

  stop(): void {
    this.#running = false;
    this.#again = false;
    this.#cancel();
    this.#emit();
  }

  localChange(): void {
    if (!this.#running) {
      return;
    }
    if (this.#syncing !== undefined) {
      this.#again = true;
      return;
    }
    if (this.#failuresInARow > 0) {
      return;
    }
    this.#scheduleNoLaterThan(this.#afterEditMs);
  }

  networkBack(): void {
    if (this.#running && this.#syncing === undefined && this.#failuresInARow > 0) {
      this.#schedule(0);
    }
  }

  syncNow(): Promise<SyncResult> {
    if (this.#syncing !== undefined) {
      this.#again = true;
      return this.#syncing;
    }
    return this.#run();
  }

  #run(): Promise<SyncResult> {
    this.#cancel();
    const running = this.#sync().then((result) => {
      this.#finish(result);
      return result;
    });
    this.#syncing = running;
    this.#emit();
    return running;
  }

  #finish(result: SyncResult): void {
    this.#syncing = undefined;
    if (result.ok) {
      this.#lastSuccessAt = this.#timers.now();
      this.#lastFailure = undefined;
      this.#failuresInARow = 0;
    } else {
      this.#lastFailure = result;
      this.#failuresInARow += 1;
    }
    if (this.#running) {
      if (!result.ok) {
        this.#again = false;
        this.#schedule(this.#retryDelay(result));
      } else if (this.#again) {
        this.#again = false;
        this.#schedule(this.#afterEditMs);
      } else {
        this.#schedule(this.#intervalMs);
      }
    }
    this.#emit();
  }

  #retryDelay(failure: SyncFailure): number {
    if (!failure.retryable) {
      return this.#longestRetryMs;
    }
    const doubled = this.#firstRetryMs * 2 ** Math.min(this.#failuresInARow - 1, 16);
    const longest = failure.status === undefined ? Math.min(this.#longestOfflineRetryMs, this.#longestRetryMs) : this.#longestRetryMs;
    return Math.min(doubled, longest);
  }

  #scheduleNoLaterThan(delayMs: number): void {
    const at = this.#timers.now() + delayMs;
    if (this.#nextSyncAt !== undefined && this.#nextSyncAt <= at) {
      return;
    }
    this.#schedule(delayMs);
  }

  #schedule(delayMs: number): void {
    this.#cancel();
    this.#nextSyncAt = this.#timers.now() + delayMs;
    this.#cancelTimer = this.#timers.after(delayMs, () => {
      this.#cancelTimer = undefined;
      this.#nextSyncAt = undefined;
      if (this.#running && this.#syncing === undefined) {
        void this.#run();
      }
    });
    this.#emit();
  }

  #cancel(): void {
    this.#cancelTimer?.();
    this.#cancelTimer = undefined;
    this.#nextSyncAt = undefined;
  }

  #emit(): void {
    const status = this.status;
    for (const listener of this.#listeners) {
      listener(status);
    }
  }
}
