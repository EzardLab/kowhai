import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const summarySentences = 3;

export const summaryJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sentences"],
  properties: {
    sentences: {
      type: "array",
      minItems: 1,
      maxItems: summarySentences,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "page", "quote"],
        properties: {
          text: { type: "string", description: "One sentence of the summary, in your own words." },
          page: { type: "integer", minimum: 1, description: "Page number of the file the quote was copied from." },
          quote: { type: "string", description: "One to three sentences copied exactly from that page that back this sentence." },
        },
      },
    },
  },
} as const;

const sentenceSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  page: z.number().int().min(1),
  quote: z.string().trim().min(1),
});

const summarySchema = z.object({ sentences: z.array(sentenceSchema).min(1).max(summarySentences) });

export type RawSentence = z.infer<typeof sentenceSchema>;

export type SummaryParse = { readonly ok: true; readonly sentences: readonly RawSentence[] } | { readonly ok: false; readonly error: string };

export function parseSummaryOutput(structured: unknown, text: string): SummaryParse {
  if (structured !== undefined) {
    const parsed = summarySchema.safeParse(structured);
    return parsed.success ? { ok: true, sentences: parsed.data.sentences } : { ok: false, error: z.prettifyError(parsed.error) };
  }
  const fromText = parseJson(summarySchema, text);
  return fromText.ok ? { ok: true, sentences: fromText.value.sentences } : { ok: false, error: fromText.error };
}
