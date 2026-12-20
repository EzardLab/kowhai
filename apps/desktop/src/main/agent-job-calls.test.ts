import { describe, expect, it } from "vitest";
import { extractClaimsJobCall, findPapersJobCall, jobStart } from "./agent-job-calls";
import { JobScheduler } from "./job-scheduler";

type Report = { readonly ok: true } | { readonly ok: false; readonly message: string };

function lane(limit = 1, queueLimit?: number) {
  const scheduler = new JobScheduler({ limit, ...(queueLimit === undefined ? {} : { queueLimit }) });
  return { scheduler, jobs: scheduler.lane<Report>() };
}

const never = (): Promise<Report> => new Promise(() => undefined);

describe("jobStart", () => {
  it("answers as soon as the job has a task, while it still runs", async () => {
    const { scheduler, jobs } = lane();
    const job = jobs.submit({
      kind: "find-papers",
      key: "a",
      subject: "a",
      stopped: () => ({ ok: false, message: "stopped" }), refused: (message) => ({ ok: false, message }),
      run: (_signal, onJobStarted) => {
        onJobStarted("task-1");
        return never();
      },
    });
    expect(await jobStart(scheduler, job)).toEqual({ ok: true, taskId: "task-1" });
  });

  it("says a job waits in the queue, and its place, instead of refusing it", async () => {
    const { scheduler, jobs } = lane();
    jobs.submit({ kind: "find-papers", key: "a", subject: "a", stopped: () => ({ ok: false, message: "stopped" }), refused: (message) => ({ ok: false, message }), run: never });
    const second = jobs.submit({ kind: "find-papers", key: "b", subject: "b", stopped: () => ({ ok: false, message: "stopped" }), refused: (message) => ({ ok: false, message }), run: never });
    expect(await jobStart(scheduler, second)).toEqual({ ok: true, taskId: second.id, place: 1 });
  });

  it("says the queue is full instead of queueing without end", async () => {
    const { scheduler, jobs } = lane(1, 1);
    const request = (key: string) => ({ kind: "find-papers" as const, key, subject: key, stopped: (): Report => ({ ok: false, message: "stopped" }), refused: (message: string): Report => ({ ok: false, message }), run: never });
    jobs.submit(request("a"));
    jobs.submit(request("b"));
    expect(await jobStart(scheduler, jobs.submit(request("c")))).toEqual({ ok: false, message: "AI 工作的佇列已滿（1 個在排隊）。請等前面的完成，或到「任務」停止一些。" });
  });

  it("says why a job did not start", async () => {
    const { scheduler, jobs } = lane(3);
    expect(await jobStart(scheduler, { ok: false, message: "no pdf" })).toEqual({ ok: false, message: "no pdf" });
    const failing = jobs.submit({ kind: "find-papers", key: "a", subject: "a", stopped: () => ({ ok: false, message: "stopped" }), refused: (message) => ({ ok: false, message }), run: () => Promise.resolve({ ok: false, message: "no claude" }) });
    expect(await jobStart(scheduler, failing)).toEqual({ ok: false, message: "no claude" });
    const crashing = jobs.submit({ kind: "find-papers", key: "b", subject: "b", stopped: () => ({ ok: false, message: "stopped" }), refused: (message) => ({ ok: false, message }), run: () => Promise.reject(new Error("disk")) });
    expect(await jobStart(scheduler, crashing)).toEqual({ ok: false, message: "disk" });
  });
});

describe("job calls", () => {
  it("take a topic or a paper id and nothing else", () => {
    const unused = () => {
      throw new Error("must not run");
    };
    const scheduler = new JobScheduler();
    const find = findPapersJobCall({ submit: unused, scheduler });
    const extract = extractClaimsJobCall({ submit: unused, scheduler });
    expect(find.parse("  loop   twins ")).toBe("loop twins");
    expect(find.parse({ topic: "loop twins" })).toBeUndefined();
    expect(extract.parse("p1")).toBe("p1");
    expect(extract.parse("")).toBeUndefined();
  });
});
