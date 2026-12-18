import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { serveMcp } from "./mcp-stdio.ts";

describe("serveMcp", () => {
  it("answers each request line with one line and stops when input ends", async () => {
    const input = new PassThrough();
    const written: string[] = [];
    const served = serveMcp(input, (line) => written.push(line), {
      call: () => Promise.resolve({ ok: false, message: "closed" }),
    });
    input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
    input.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    input.end('{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n');
    await served;
    expect(written).toHaveLength(2);
    expect(written[0]).toBe('{"jsonrpc":"2.0","id":1,"result":{}}\n');
    expect(written[1]).toContain('"id":2');
    expect(written.every((line) => line.endsWith("\n") && !line.slice(0, -1).includes("\n"))).toBe(true);
  });
});
