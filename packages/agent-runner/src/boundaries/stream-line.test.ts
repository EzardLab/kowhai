import { describe, expect, it } from "vitest";
import { parseStreamLine } from "./stream-line";

const recordedResult = JSON.stringify({
  type: "result",
  subtype: "success",
  is_error: true,
  duration_ms: 92,
  num_turns: 1,
  result: "Authentication error",
  session_id: "4e1387f0-6749-4365-88ba-86085caecb94",
  total_cost_usd: 0,
  usage: { input_tokens: 0 },
  modelUsage: {},
  permission_denials: [],
});

describe("parseStreamLine", () => {
  it("reads a result line shaped like claude 2.1.346 output", () => {
    expect(parseStreamLine(recordedResult)).toEqual({
      kind: "result",
      result: {
        isError: true,
        text: "Authentication error",
        structured: undefined,
        sessionId: "4e1387f0-6749-4365-88ba-86085caecb94",
        numTurns: 1,
        durationMs: 92,
        costUsd: 0,
      },
    });
  });

  it("reads the init line and assistant text", () => {
    expect(parseStreamLine('{"type":"system","subtype":"init","session_id":"s","model":"m","tools":[]}'))
      .toEqual({ kind: "init", sessionId: "s", model: "m" });
    expect(parseStreamLine('{"type":"assistant","message":{"content":[{"type":"text","text":"a"},{"type":"tool_use"},{"type":"text","text":"b"}]}}'))
      .toEqual({ kind: "text", text: "ab" });
  });

  it("passes unknown event types through by name", () => {
    expect(parseStreamLine('{"type":"autocompact_state","value":1}')).toEqual({ kind: "other", type: "autocompact_state" });
    expect(parseStreamLine('{"type":"system","subtype":"hook_started"}')).toEqual({ kind: "other", type: "system" });
  });

  it("marks lines that are not JSON or a broken result", () => {
    expect(parseStreamLine("not json")).toMatchObject({ kind: "invalid" });
    expect(parseStreamLine('{"type":"result"}')).toMatchObject({ kind: "invalid" });
  });
});
