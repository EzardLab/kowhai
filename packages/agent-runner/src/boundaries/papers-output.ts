import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const maxFoundPapers = 20;

export const papersJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["papers"],
  properties: {
    papers: {
      type: "array",
      maxItems: maxFoundPapers,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "reason"],
        properties: {
          title: { type: "string", description: "The paper's title as shown on the page where you found it." },
          doi: { type: "string", description: "The paper's DOI, copied from a page you opened in this run." },
          arxivId: { type: "string", description: "The paper's arXiv id, copied from a page you opened in this run." },
          reason: { type: "string", description: "One sentence on why the paper fits the topic." },
        },
      },
    },
  },
} as const;

const optionalId = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

const foundPaperSchema = z.object({
  title: z.string().trim().min(1),
  doi: optionalId,
  arxivId: optionalId,
  reason: z.string().trim().min(1),
});

const papersSchema = z.object({ papers: z.array(foundPaperSchema).max(maxFoundPapers) });

export type FoundPaper = z.infer<typeof foundPaperSchema>;

export type PapersParse = { readonly ok: true; readonly papers: readonly FoundPaper[] } | { readonly ok: false; readonly error: string };

export function parsePapersOutput(structured: unknown, text: string): PapersParse {
  if (structured !== undefined) {
    const parsed = papersSchema.safeParse(structured);
    return parsed.success ? { ok: true, papers: parsed.data.papers } : { ok: false, error: z.prettifyError(parsed.error) };
  }
  const fromText = parseJson(papersSchema, text);
  return fromText.ok ? { ok: true, papers: fromText.value.papers } : { ok: false, error: fromText.error };
}
