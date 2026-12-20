import { describe, expect, it } from "vitest";
import { holdQuitUntilStepsEnd, runQuitSteps } from "./quit-steps";

interface Deferred {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
}

function deferred(): Deferred {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function quitRequest(): { readonly preventDefault: () => void; readonly prevented: () => boolean } {
  let prevented = false;
  return {
    preventDefault: () => {
      prevented = true;
    },
    prevented: () => prevented,
  };
}

describe("quit steps", () => {
  it("runs every step in order even when an earlier one fails, and reports each failure", async () => {
    const ran: string[] = [];
    const failures: string[] = [];
    await runQuitSteps(
      [
        { name: "agents", run: () => Promise.reject(new Error("socket file busy")) },
        {
          name: "library",
          run: () => {
            ran.push("library");
            return Promise.resolve();
          },
        },
        {
          name: "lock",
          run: () => {
            ran.push("lock");
            return Promise.resolve();
          },
        },
      ],
      (name, error) => {
        failures.push(`${name}: ${error instanceof Error ? error.message : "?"}`);
      },
    );
    expect(ran).toEqual(["library", "lock"]);
    expect(failures).toEqual(["agents: socket file busy"]);
  });
});

describe("holding quit until the quit steps end", () => {
  it("holds a second quit request while the steps run, then quits exactly once and lets that quit through", async () => {
    const slowJobs = deferred();
    const ran: string[] = [];
    let quits = 0;
    const quitCalled = deferred();
    const onQuitRequest = holdQuitUntilStepsEnd({
      steps: [
        { name: "AI jobs", run: () => slowJobs.promise },
        {
          name: "library lock",
          run: () => {
            ran.push("library lock");
            return Promise.resolve();
          },
        },
      ],
      onError: () => undefined,
      quit: () => {
        quits += 1;
        quitCalled.resolve();
      },
    });

    const first = quitRequest();
    onQuitRequest(first);
    expect(first.prevented()).toBe(true);

    const second = quitRequest();
    onQuitRequest(second);
    expect(second.prevented()).toBe(true);
    expect(quits).toBe(0);

    slowJobs.resolve();
    await quitCalled.promise;
    expect(ran).toEqual(["library lock"]);
    expect(quits).toBe(1);

    const afterSteps = quitRequest();
    onQuitRequest(afterSteps);
    expect(afterSteps.prevented()).toBe(false);
    expect(quits).toBe(1);
  });

  it("still releases the lock and quits when a step throws", async () => {
    const ran: string[] = [];
    const failures: string[] = [];
    const quitCalled = deferred();
    const onQuitRequest = holdQuitUntilStepsEnd({
      steps: [
        {
          name: "library",
          run: () => {
            throw new Error("disk full");
          },
        },
        {
          name: "library lock",
          run: () => {
            ran.push("library lock");
            return Promise.resolve();
          },
        },
      ],
      onError: (name) => {
        failures.push(name);
      },
      quit: () => {
        quitCalled.resolve();
      },
    });

    const request = quitRequest();
    onQuitRequest(request);
    expect(request.prevented()).toBe(true);
    await quitCalled.promise;
    expect(ran).toEqual(["library lock"]);
    expect(failures).toEqual(["library"]);
  });
});
