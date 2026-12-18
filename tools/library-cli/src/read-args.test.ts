import { describe, expect, it } from "vitest";
import { parsePages, parseReadArgs } from "./read-args.ts";

describe("parseReadArgs", () => {
  it("reads search words, quoted or not, with a folder and a limit", () => {
    expect(parseReadArgs(["papers", "thermal striping", "sodium", "--folder", "Loops", "--limit", "5"])).toEqual({
      ok: true,
      command: { kind: "papers", words: ["thermal", "striping", "sodium"], folder: "Loops", limit: 5 },
    });
  });

  it("reads pages and words to find", () => {
    expect(parseReadArgs(["text", "p-1", "--pages", "3-8", "--find", "heat flux"])).toEqual({
      ok: true,
      command: { kind: "text", paper: "p-1", pages: { first: 3, last: 8 }, find: "heat flux" },
    });
  });

  it("says what is wrong instead of guessing", () => {
    const refused = [[], ["delete", "p-1"], ["paper"], ["paper", "a", "b"], ["note", "a", "--pages", "2"], ["papers", "--limit", "0"], ["text", "a", "--pages", "8-3"], ["papers", "--all"], ["text", "a", "--find", " "]];
    for (const args of refused) {
      expect(parseReadArgs(args), args.join(" ")).toMatchObject({ ok: false });
    }
  });
});

describe("parsePages", () => {
  it("takes one page or a range", () => {
    expect(parsePages("4")).toEqual({ first: 4, last: 4 });
    expect(parsePages("0")).toBeUndefined();
    expect(parsePages("1-2-3")).toBeUndefined();
  });
});
