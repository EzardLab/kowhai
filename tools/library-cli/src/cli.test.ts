import { describe, expect, it } from "vitest";
import { parseExportArgs, runCli, usage } from "./cli.ts";

describe("runCli", () => {
  it("prints the version", () => {
    expect(runCli(["--version"])).toBe("library-cli 0.0.0");
  });

  it("prints usage for anything else", () => {
    expect(runCli([])).toBe(usage);
  });
});

describe("parseExportArgs", () => {
  it("reads the two folders", () => {
    expect(parseExportArgs(["sync", "out"])).toEqual({ syncFolder: "sync", outFolder: "out" });
  });

  it("reads --as before or after the folders", () => {
    expect(parseExportArgs(["sync", "out", "--as", "m-1"])).toEqual({ syncFolder: "sync", outFolder: "out", memberId: "m-1" });
    expect(parseExportArgs(["--as", "m-1", "sync", "out"])).toEqual({ syncFolder: "sync", outFolder: "out", memberId: "m-1" });
  });

  it("refuses a missing folder, an extra one or an empty --as", () => {
    expect(parseExportArgs(["sync"])).toBeUndefined();
    expect(parseExportArgs(["sync", "out", "extra"])).toBeUndefined();
    expect(parseExportArgs(["sync", "out", "--as"])).toBeUndefined();
  });
});
