import { describe, expect, it } from "vitest";
import { cmdLine, quoteForCmd } from "./command-line";

describe("cmd.exe quoting", () => {
  it("quotes and caret-escapes each argument", () => {
    expect(quoteForCmd("a b")).toBe('^"a^ b^"');
    expect(quoteForCmd('say "hi"')).toBe('^"say^ \\^"hi\\^"^"');
    expect(quoteForCmd("100% & more")).toBe('^"100^%^ ^&^ more^"');
  });

  it("doubles backslashes before a quote and at the end", () => {
    expect(quoteForCmd("dir\\")).toBe('^"dir\\\\^"');
    expect(quoteForCmd('a\\"b')).toBe('^"a\\\\\\^"b^"');
  });

  it("wraps the whole line in one pair of quotes for cmd /s /c", () => {
    expect(cmdLine("C:\\Program Files\\claude.cmd", ["-p"])).toBe('"C:\\Program^ Files\\claude.cmd ^"-p^""');
  });
});
