import { describe, expect, it } from "vitest";
import { extractClaimsJobCall, findPapersJobCall, startJobInBackground } from "./agent-job-calls";

describe("startJobInBackground", () => {
  it("answers as soon as the job has a task, while it still runs", async () => {
    const started = await startJobInBackground((onJobStarted) => {
      onJobStarted("task-1");
      return new Promise(() => undefined);
    });
    expect(started).toEqual({ ok: true, taskId: "task-1" });
  });

  it("says why a job did not start", async () => {
    expect(await startJobInBackground(() => Promise.resolve({ ok: false, message: "busy" }))).toEqual({ ok: false, message: "busy" });
    expect(await startJobInBackground(() => Promise.reject(new Error("disk")))).toEqual({ ok: false, message: "disk" });
  });
});

describe("job calls", () => {
  it("take a topic or a paper id and nothing else", () => {
    const unused = () => Promise.reject(new Error("must not run"));
    const find = findPapersJobCall({ start: unused });
    const extract = extractClaimsJobCall({ extract: unused });
    expect(find.parse("  loop   twins ")).toBe("loop twins");
    expect(find.parse({ topic: "loop twins" })).toBeUndefined();
    expect(extract.parse("p1")).toBe("p1");
    expect(extract.parse("")).toBeUndefined();
  });
});
