import { describe, expect, it } from "vitest";
import { runQuitSteps } from "./quit-steps";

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
