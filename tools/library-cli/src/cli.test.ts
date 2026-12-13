import { describe, expect, it } from "vitest";
import { runCli, usage } from "./cli.ts";

describe("runCli", () => {
  it("prints the version", () => {
    expect(runCli(["--version"])).toBe("library-cli 0.0.0");
  });

  it("prints usage for anything else", () => {
    expect(runCli([])).toBe(usage);
  });
});
