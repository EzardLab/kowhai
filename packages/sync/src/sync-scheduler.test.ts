import { describe, expect, it } from "vitest";
import type { SyncFailure, SyncResult } from "./library-sync";
import { SyncScheduler, type SchedulerTimers } from "./sync-scheduler";

class ManualClock implements SchedulerTimers {
  #now = 0;
  #timers: { at: number; run: () => void; live: boolean }[] = [];

  readonly now = (): number => this.#now;

  readonly after = (ms: number, run: () => void): (() => void) => {
    const timer = { at: this.#now + ms, run, live: true };
    this.#timers.push(timer);
    return () => {
      timer.live = false;
    };
  };

  get pending(): number {
    return this.#timers.filter((timer) => timer.live).length;
  }

  async advance(ms: number): Promise<void> {
    const end = this.#now + ms;
    for (;;) {
      const due = this.#timers.filter((timer) => timer.live && timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (due === undefined) {
        break;
      }
      due.live = false;
      this.#now = due.at;
      due.run();
      await flush();
    }
    this.#now = end;
    await flush();
  }
}

async function flush(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await Promise.resolve();
  }
}

const success: SyncResult = { ok: true, storeCalls: 1, downloaded: [], uploaded: false, skipped: [], uploadBytes: 0 };

function failure(retryable: boolean, status = 503): SyncFailure {
  return { ok: false, storeCalls: 1, downloaded: [], message: `status ${String(status)}`, status, retryable };
}

function setup(results: SyncResult[] = []): { clock: ManualClock; scheduler: SyncScheduler; calls: number[] } {
  const clock = new ManualClock();
  const calls: number[] = [];
  const scheduler = new SyncScheduler({
    timers: clock,
    afterEditMs: 3_000,
    intervalMs: 60_000,
    firstRetryMs: 5_000,
    longestRetryMs: 300_000,
    sync: () => {
      calls.push(clock.now());
      return Promise.resolve(results.shift() ?? success);
    },
  });
  return { clock, scheduler, calls };
}

describe("SyncScheduler", () => {
  it("syncs at start, then every minute", async () => {
    const { clock, scheduler, calls } = setup();
    scheduler.start();
    await clock.advance(150_000);
    expect(calls).toEqual([0, 60_000, 120_000]);
    expect(scheduler.status).toMatchObject({ running: true, lastSuccessAt: 120_000, nextSyncAt: 180_000 });
  });

  it("syncs a few seconds after a local edit and folds quick edits into one sync", async () => {
    const { clock, scheduler, calls } = setup();
    scheduler.start();
    await clock.advance(10_000);
    scheduler.localChange();
    await clock.advance(1_000);
    scheduler.localChange();
    await clock.advance(1_000);
    scheduler.localChange();
    await clock.advance(5_000);
    expect(calls).toEqual([0, 13_000]);
  });

  it("does nothing while stopped and nothing more after stop", async () => {
    const { clock, scheduler, calls } = setup();
    scheduler.localChange();
    await clock.advance(120_000);
    expect(calls).toEqual([]);
    scheduler.start();
    await clock.advance(1);
    scheduler.stop();
    scheduler.localChange();
    await clock.advance(600_000);
    expect(calls).toEqual([120_000]);
    expect(clock.pending).toBe(0);
    expect(scheduler.status.running).toBe(false);
  });

  it("backs off after failures that can be retried, up to five minutes, then goes back to normal", async () => {
    const { clock, scheduler, calls } = setup([
      failure(true),
      failure(true),
      failure(true),
      failure(true),
      failure(true),
      failure(true),
      failure(true),
    ]);
    scheduler.start();
    await clock.advance(1_000_000);
    const gaps = calls.slice(1).map((at, index) => at - (calls[index] ?? 0));
    expect(gaps.slice(0, 8)).toEqual([5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 60_000]);
    expect(scheduler.status).toMatchObject({ failuresInARow: 0, lastFailure: undefined });
  });

  it("keeps trying every 30 seconds at most while Drive cannot be reached at all", async () => {
    const offline: SyncFailure = { ...failure(true), status: undefined, message: "Could not reach Google Drive: fetch failed" };
    const { clock, scheduler, calls } = setup(Array.from({ length: 6 }, () => offline));
    scheduler.start();
    await clock.advance(200_000);
    const gaps = calls.slice(1).map((at, index) => at - (calls[index] ?? 0));
    expect(gaps.slice(0, 7)).toEqual([5_000, 10_000, 20_000, 30_000, 30_000, 30_000, 60_000]);
    expect(scheduler.status.failuresInARow).toBe(0);
  });

  it("waits the longest time after a failure that retrying will not fix", async () => {
    const { clock, scheduler, calls } = setup([failure(false, 400)]);
    scheduler.start();
    await clock.advance(1);
    expect(scheduler.status).toMatchObject({ failuresInARow: 1, nextSyncAt: 300_000 });
    expect(scheduler.status.lastFailure?.status).toBe(400);
    await clock.advance(300_000);
    expect(calls).toEqual([0, 300_000]);
  });

  it("does not shorten a retry wait because of an edit, but tries at once when the network is back", async () => {
    const { clock, scheduler, calls } = setup([failure(true), failure(true)]);
    scheduler.start();
    await clock.advance(1);
    await clock.advance(5_000);
    scheduler.localChange();
    await clock.advance(5_000);
    expect(calls).toEqual([0, 5_000]);
    scheduler.networkBack();
    await clock.advance(1);
    expect(calls).toEqual([0, 5_000, 10_001]);
    expect(scheduler.status.failuresInARow).toBe(0);
  });

  it("syncs again soon after an edit made during a sync", async () => {
    const clock = new ManualClock();
    const calls: number[] = [];
    let release: (() => void) | undefined;
    const scheduler = new SyncScheduler({
      timers: clock,
      afterEditMs: 3_000,
      intervalMs: 60_000,
      sync: () => {
        calls.push(clock.now());
        return new Promise((resolve) => {
          release = () => {
            resolve(success);
          };
        });
      },
    });
    scheduler.start();
    await clock.advance(1);
    expect(scheduler.status.syncing).toBe(true);
    scheduler.localChange();
    await clock.advance(1_000);
    release?.();
    await clock.advance(0);
    await clock.advance(3_000);
    expect(calls).toEqual([0, 4_001]);
  });

  it("runs a manual sync now and shares a sync that is already running", async () => {
    const { clock, scheduler, calls } = setup();
    const first = scheduler.syncNow();
    const second = scheduler.syncNow();
    expect(first).toBe(second);
    expect(await first).toEqual(success);
    expect(calls).toEqual([0]);
    expect(scheduler.status.lastSuccessAt).toBe(0);
    expect(clock.pending).toBe(0);
  });

  it("tells listeners about each change of status", async () => {
    const { clock, scheduler } = setup([failure(true)]);
    const seen: string[] = [];
    scheduler.onStatus((status) => {
      seen.push(`${status.syncing ? "syncing" : "idle"}:${String(status.failuresInARow)}`);
    });
    scheduler.start();
    await clock.advance(1);
    expect(seen).toEqual(["idle:0", "syncing:0", "idle:1", "idle:1"]);
  });
});
