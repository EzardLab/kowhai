import { describe, expect, it } from "vitest";
import { extractClaimsJobCall, findPapersJobCall, jobStart } from "./agent-job-calls";
import { JobScheduler } from "./job-scheduler";

type Report = { readonly ok: true } | { readonly ok: false; readonly message: string };

function lane(limit = 1) {
  const scheduler = new JobScheduler({ limit });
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
      stopped: () => ({ ok: false, message: "stopped" }),
      run: (_signal, onJobStarted) => {
        onJobStarted("task-1");
        return never();
      },
    });
    expect(await jobStart(scheduler, job)).toEqual({ ok: true, taskId: "task-1" });
  });

  it("says a job waits in the queue, and its place, instead of refusing it", async () => {
    const { scheduler, jobs } = lane();
    jobs.submit({ kind: "find-papers", key: "a", subject: "a", stopped: () => ({ ok: false, message: "stopped" }), run: never });
    const second = jobs.submit({ kind: "find-papers", key: "b", subject: "b", stopped: () => ({ ok: false, message: "stopped" }), run: never });
    expect(await jobStart(scheduler, second)).toEqual({ ok: true, taskId: second.id, place: 1 });
  });

  it("says why a job did not start", async () => {
    const { scheduler, jobs } = lane(3);
    expect(await jobStart(scheduler, { ok: false, message: "no pdf" })).toEqual({ ok: false, message: "no pdf" });
    const failing = jobs.submit({ kind: "find-papers", key: "a", subject: "a", stopped: () => ({ ok: false, message: "stopped" }), run: () => Promise.resolve({ ok: false, message: "no claude" }) });
    expect(await jobStart(scheduler, failing)).toEqual({ ok: false, message: "no claude" });
    const crashing = jobs.submit({ kind: "find-papers", key: "b", subject: "b", stopped: () => ({ ok: false, message: "stopped" }), run: () => Promise.reject(new Error("disk")) });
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
