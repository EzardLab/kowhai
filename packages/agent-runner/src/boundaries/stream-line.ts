import { parseJson } from "@kowhai/core";
import { z } from "zod";

const resultLine = z.object({
  type: z.literal("result"),
  subtype: z.string().optional(),
  is_error: z.boolean(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  session_id: z.string(),
  num_turns: z.number().optional(),
  duration_ms: z.number().optional(),
  total_cost_usd: z.number().optional(),
});

const initLine = z.object({
  type: z.literal("system"),
  subtype: z.literal("init"),
  session_id: z.string(),
  model: z.string().optional(),
});

const assistantLine = z.object({
  type: z.literal("assistant"),
  message: z.object({
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  }),
});

const anyLine = z.object({ type: z.string() });

export interface StreamResult {
  readonly isError: boolean;
  readonly text: string;
  readonly structured: unknown;
  readonly sessionId: string;
  readonly numTurns: number | undefined;
  readonly durationMs: number | undefined;
  readonly costUsd: number | undefined;
}

export type StreamLine =
  | { readonly kind: "init"; readonly sessionId: string; readonly model: string | undefined }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "result"; readonly result: StreamResult }
  | { readonly kind: "other"; readonly type: string }
  | { readonly kind: "invalid"; readonly error: string };

export function parseStreamLine(line: string): StreamLine {
  const shape = parseJson(anyLine, line);
  if (!shape.ok) {
    return { kind: "invalid", error: shape.error };
  }
  switch (shape.value.type) {
    case "result": {
      const parsed = parseJson(resultLine, line);
      if (!parsed.ok) {
        return { kind: "invalid", error: parsed.error };
      }
      const value = parsed.value;
      return {
        kind: "result",
        result: {
          isError: value.is_error,
          text: value.result ?? "",
          structured: value.structured_output,
          sessionId: value.session_id,
          numTurns: value.num_turns,
          durationMs: value.duration_ms,
          costUsd: value.total_cost_usd,
        },
      };
    }
    case "system": {
      const parsed = parseJson(initLine, line);
      return parsed.ok
        ? { kind: "init", sessionId: parsed.value.session_id, model: parsed.value.model }
        : { kind: "other", type: "system" };
    }
    case "assistant": {
      const parsed = parseJson(assistantLine, line);
      if (!parsed.ok) {
        return { kind: "other", type: "assistant" };
      }
      const text = parsed.value.message.content
        .flatMap((block) => (block.type === "text" && block.text !== undefined ? [block.text] : []))
        .join("");
      return text === "" ? { kind: "other", type: "assistant" } : { kind: "text", text };
    }
    default:
      return { kind: "other", type: shape.value.type };
  }
}
