import { describe, expect, it } from "vitest";
import { JobScheduler, maxQueuedJobs, maxRunningJobs, quittingMessage, stopJobsForQuit, type JobRequest } from "./job-scheduler";

interface Held {
  readonly key: string;
  readonly signal: AbortSignal;
  readonly finish: (value: string) => void;
  readonly crash: (error: Error) => void;
  readonly startJob: (jobId: string) => void;
}

function harness(limit?: number, queueLimit?: number) {
  const scheduler = new JobScheduler({ ...(limit === undefined ? {} : { limit }), ...(queueLimit === undefined ? {} : { queueLimit }), now: () => "2026-12-20T10:00:00.000Z" });
  const lane = scheduler.lane<string>();
  const held: Held[] = [];
  const request = (key: string, overrides: Partial<JobRequest<string>> = {}): JobRequest<string> => ({
    kind: "find-papers",
    key,
    subject: key,
    stopped: () => `${key} stopped`,
    refused: (message) => `${key} refused: ${message}`,
    run: (signal, onJobStarted) =>
      new Promise<string>((resolve, reject) => {
        signal.addEventListener("abort", () => {
          resolve(`${key} cancelled`);
        });
        held.push({ key, signal, finish: resolve, crash: reject, startJob: onJobStarted });
      }),
    ...overrides,
  });
  const running = (): string[] => held.filter((each) => !each.signal.aborted).map((each) => each.key);
  return { scheduler, lane, held, request, running };
}

function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("JobScheduler", () => {
  it("runs at most three claude -p jobs by default and queues the rest in order", async () => {
    const { scheduler, lane, held, request } = harness();
    expect(maxRunningJobs).toBe(3);
    const jobs = ["a", "b", "c", "d", "e"].map((key) => lane.submit(request(key)));
    expect(held.map((each) => each.key)).toEqual(["a", "b", "c"]);
    expect(scheduler.active.map((each) => [each.subject, each.state, each.place])).toEqual([
      ["a", "running", undefined],
      ["b", "running", undefined],
      ["c", "running", undefined],
      ["d", "queued", 1],
      ["e", "queued", 2],
    ]);
    expect(scheduler.place(jobs[4]?.id ?? "")).toBe(2);

    held[1]?.finish("b done");
    expect(await jobs[1]?.result).toBe("b done");
    await settled();
    expect(held.map((each) => each.key)).toEqual(["a", "b", "c", "d"]);
    expect(scheduler.place(jobs[4]?.id ?? "")).toBe(1);
  });

  it("takes the limit from one place and never runs more than it", async () => {
    const { lane, held, request } = harness(1);
    const first = lane.submit(request("a"));
    lane.submit(request("b"));
    expect(held.map((each) => each.key)).toEqual(["a"]);
    held[0]?.finish("a done");
    await first.result;
    await settled();
    expect(held.map((each) => each.key)).toEqual(["a", "b"]);
  });

  it("drops a queued job on cancel without starting it, and answers with its stopped result", async () => {
    const { scheduler, lane, held, request } = harness(1);
    lane.submit(request("a"));
    const queued = lane.submit(request("b"));
    const after = lane.submit(request("c"));
    expect(scheduler.cancel(queued.id)).toBe(true);
    expect(await queued.result).toBe("b stopped");
    expect(await queued.started).toBeUndefined();
    expect(scheduler.place(after.id)).toBe(1);
    expect(held.map((each) => each.key)).toEqual(["a"]);
    expect(scheduler.cancel(queued.id)).toBe(false);
  });

  it("stops a running job by its own id or its library job id, and the next one takes its place", async () => {
    const { scheduler, lane, held, request } = harness(1);
    const first = lane.submit(request("a"));
    const second = lane.submit(request("b"));
    held[0]?.startJob("job-a");
    expect(await first.started).toBe("job-a");
    expect(scheduler.runningJobs).toEqual(["job-a"]);
    expect(scheduler.active[0]).toMatchObject({ id: first.id, jobId: "job-a", state: "running" });
    expect(scheduler.cancel("job-a")).toBe(true);
    expect(held[0]?.signal.aborted).toBe(true);
    expect(await first.result).toBe("a cancelled");
    await settled();
    expect(held.map((each) => each.key)).toEqual(["a", "b"]);
    expect(scheduler.cancel(second.id)).toBe(true);
    expect(await second.result).toBe("b cancelled");
    await settled();
    expect(scheduler.active).toEqual([]);
  });

  it("returns the job already queued or running for the same target instead of running it twice", async () => {
    const { scheduler, lane, held, request } = harness(1);
    const running = lane.submit(request("topic"));
    const again = lane.submit(request("topic"));
    expect(again).toMatchObject({ id: running.id, joined: true });
    const queued = lane.submit(request("other"));
    expect(lane.submit(request("other"))).toMatchObject({ id: queued.id, joined: true });
    expect(scheduler.active).toHaveLength(2);
    held[0]?.finish("found");
    expect(await again.result).toBe("found");
    await settled();
    const later = lane.submit(request("topic"));
    expect(later.joined).toBe(false);
    expect(later.id).not.toBe(running.id);
  });

  it("keeps lanes apart, so two kinds may share a key", () => {
    const { scheduler, request } = harness();
    const claims = scheduler.lane<string>().submit(request("p1", { kind: "extract-claims" }));
    const related = scheduler.lane<string>().submit(request("p1"));
    expect(related.id).not.toBe(claims.id);
  });

  it("frees the slot of a job that fails or throws", async () => {
    const { scheduler, lane, held, request } = harness(1);
    const failing = lane.submit(request("a"));
    lane.submit(request("b"));
    const throwing = lane.submit(
      request("c", {
        run: () => {
          throw new Error("no claude");
        },
      }),
    );
    lane.submit(request("d"));
    held[0]?.crash(new Error("broken"));
    await expect(failing.result).rejects.toThrow("broken");
    expect(await failing.started).toBeUndefined();
    await settled();
    expect(held.map((each) => each.key)).toEqual(["a", "b"]);
    held[1]?.finish("b done");
    await expect(throwing.result).rejects.toThrow("no claude");
    await settled();
    expect(held.map((each) => each.key)).toEqual(["a", "b", "d"]);
    expect(scheduler.active.map((each) => each.subject)).toEqual(["d"]);
  });

  it("stops every running and queued job at once, and says how many", async () => {
    const { scheduler, lane, held, request } = harness(1);
    const claims = scheduler.lane<string>();
    const search = lane.submit(request("a"));
    const paper = claims.submit(request("p", { kind: "extract-claims" }));
    const other = lane.submit(request("b"));
    expect(scheduler.stopAll()).toBe(3);
    expect(await paper.result).toBe("p stopped");
    expect(await other.result).toBe("b stopped");
    expect(await search.result).toBe("a cancelled");
    expect(held.map((each) => each.key)).toEqual(["a"]);
    await settled();
    expect(scheduler.active).toEqual([]);
    expect(scheduler.stopAll()).toBe(0);
  });

  it("refuses a new job once the queue holds the most it may, with how many wait", async () => {
    const { scheduler, lane, held, request } = harness(1, 2);
    expect(maxQueuedJobs).toBe(10);
    lane.submit(request("a"));
    lane.submit(request("b"));
    const last = lane.submit(request("c"));
    const refused = lane.submit(request("d"));
    expect(refused).toMatchObject({ id: "", joined: false });
    expect(await refused.result).toBe("d refused: AI 工作的佇列已滿（2 個在排隊）。請等前面的完成，或到「任務」停止一些。");
    expect(await refused.started).toBeUndefined();
    expect(scheduler.active.map((each) => each.subject)).toEqual(["a", "b", "c"]);
    expect(lane.submit(request("c"))).toMatchObject({ id: last.id, joined: true });
    held[0]?.finish("a done");
    await settled();
    expect(lane.submit(request("d")).id).not.toBe("");
  });

  it("does not join a job that is being stopped, and starts the target again", async () => {
    const { scheduler, lane, held, request } = harness();
    const first = lane.submit(request("topic"));
    expect(scheduler.cancel(first.id)).toBe(true);
    const again = lane.submit(request("topic"));
    expect(again.joined).toBe(false);
    expect(again.id).not.toBe(first.id);
    expect(await first.result).toBe("topic cancelled");
    expect(held.map((each) => each.key)).toEqual(["topic", "topic"]);
    expect(held[1]?.signal.aborted).toBe(false);
    await settled();
    expect(lane.submit(request("topic"))).toMatchObject({ id: again.id, joined: true });
  });

  it("on quit drops the queue, stops what runs, starts nothing more and refuses new jobs", async () => {
    const { scheduler, lane, held, request } = harness(1);
    const running = lane.submit(request("a"));
    const queued = lane.submit(request("b"));
    const stopped = scheduler.stopForQuit();
    expect(held[0]?.signal.aborted).toBe(true);
    expect(await queued.result).toBe("b stopped");
    expect(await running.result).toBe("a cancelled");
    await stopped;
    expect(held.map((each) => each.key)).toEqual(["a"]);
    expect(await lane.submit(request("c")).result).toBe(`c refused: ${quittingMessage}`);
    expect(held.map((each) => each.key)).toEqual(["a"]);
  });

  it("waits on quit only so long for a job that will not stop", async () => {
    const { scheduler, lane, request } = harness(1);
    lane.submit(request("a", { run: () => new Promise(() => undefined) }));
    await stopJobsForQuit(scheduler, 5);
    expect(scheduler.active).toHaveLength(1);
  });

  it("tells listeners when a job is queued, starts, gets its library job and ends", async () => {
    const { scheduler, lane, held, request } = harness(1);
    let changes = 0;
    const stop = scheduler.onChange(() => {
      changes += 1;
    });
    const job = lane.submit(request("a"));
    expect(changes).toBe(1);
    held[0]?.startJob("job-a");
    expect(changes).toBe(2);
    held[0]?.finish("done");
    await job.result;
    await settled();
    expect(changes).toBe(3);
    stop();
    lane.submit(request("b"));
    expect(changes).toBe(3);
  });
});
