import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const maxSuggestionsPerBatch = 60;

export const classifyJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["suggestions"],
  properties: {
    suggestions: {
      type: "array",
      maxItems: maxSuggestionsPerBatch,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["paper", "reason"],
        properties: {
          paper: { type: "string", description: "The paper's label from the list, such as P3." },
          folder: { type: "string", description: "The label of an existing folder from the list, such as F2. Leave out when you give newFolder." },
          newFolder: {
            type: "object",
            additionalProperties: false,
            required: ["name"],
            properties: {
              name: { type: "string", description: "The name of a folder that does not exist yet." },
              parent: { type: "string", description: "The label of the existing folder it goes under, such as F1. Leave out for a top-level folder." },
            },
          },
          reason: { type: "string", description: "One sentence on why the paper belongs in that folder." },
        },
      },
    },
  },
} as const;

const label = z.string().trim().min(1).max(20);

const rawSuggestionSchema = z
  .object({
    paper: label,
    folder: label.optional(),
    newFolder: z.object({ name: z.string().trim().min(1).max(100), parent: label.optional() }).optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((suggestion) => (suggestion.folder === undefined) !== (suggestion.newFolder === undefined), {
    error: "Give either folder or newFolder, not both and not neither",
  });

const classifySchema = z.object({ suggestions: z.array(z.unknown()).max(maxSuggestionsPerBatch) });

export type RawSuggestion = z.infer<typeof rawSuggestionSchema>;

export interface ClassifyOutput {
  readonly suggestions: readonly RawSuggestion[];
  readonly unreadable: number;
}

export type ClassifyParse = ({ readonly ok: true } & ClassifyOutput) | { readonly ok: false; readonly error: string };

function readEach(items: readonly unknown[]): ClassifyOutput {
  const suggestions: RawSuggestion[] = [];
  let unreadable = 0;
  for (const item of items) {
    const parsed = rawSuggestionSchema.safeParse(item);
    if (parsed.success) {
      suggestions.push(parsed.data);
    } else {
      unreadable += 1;
    }
  }
  return { suggestions, unreadable };
}

export function parseClassifyOutput(structured: unknown, text: string): ClassifyParse {
  if (structured !== undefined) {
    const parsed = classifySchema.safeParse(structured);
    return parsed.success ? { ok: true, ...readEach(parsed.data.suggestions) } : { ok: false, error: z.prettifyError(parsed.error) };
  }
  const fromText = parseJson(classifySchema, text);
  return fromText.ok ? { ok: true, ...readEach(fromText.value.suggestions) } : { ok: false, error: fromText.error };
}
