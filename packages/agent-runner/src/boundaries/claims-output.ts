import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const maxClaims = 40;

export const claimsJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["claims"],
  properties: {
    claims: {
      type: "array",
      maxItems: maxClaims,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "page", "quote"],
        properties: {
          text: { type: "string", description: "The claim in one sentence, in your own words." },
          page: { type: "integer", minimum: 1, description: "Page number of the file the quote was copied from." },
          quote: { type: "string", description: "One to three sentences copied exactly from that page." },
        },
      },
    },
  },
} as const;

const claimSchema = z.object({
  text: z.string().trim().min(1),
  page: z.number().int().min(1),
  quote: z.string().trim().min(1),
});

const claimsSchema = z.object({ claims: z.array(claimSchema).max(maxClaims) });

export type RawClaim = z.infer<typeof claimSchema>;

export type ClaimsParse = { readonly ok: true; readonly claims: readonly RawClaim[] } | { readonly ok: false; readonly error: string };

export function parseClaimsOutput(structured: unknown, text: string): ClaimsParse {
  if (structured !== undefined) {
    const parsed = claimsSchema.safeParse(structured);
    return parsed.success ? { ok: true, claims: parsed.data.claims } : { ok: false, error: z.prettifyError(parsed.error) };
  }
  const fromText = parseJson(claimsSchema, text);
  return fromText.ok ? { ok: true, claims: fromText.value.claims } : { ok: false, error: fromText.error };
}
