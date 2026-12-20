import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const maxCompareQuestions = 30;

export function compareJsonSchema(questionCount: number) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["answers"],
    properties: {
      answers: {
        type: "array",
        maxItems: questionCount,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["question", "answer", "page", "quote"],
          properties: {
            question: { type: "integer", minimum: 1, maximum: questionCount, description: "Number of the question this answers." },
            answer: { type: "string", description: "A short answer to the question, in your own words." },
            page: { type: "integer", minimum: 1, description: "Page number of the file the quote was copied from." },
            quote: { type: "string", description: "One to three sentences copied exactly from that page that back the answer." },
          },
        },
      },
    },
  } as const;
}

const answerSchema = z.object({
  question: z.number().int().min(1),
  answer: z.string().trim().min(1).max(2000),
  page: z.number().int().min(1),
  quote: z.string().trim().min(1),
});

const compareSchema = z.object({ answers: z.array(answerSchema).max(maxCompareQuestions) });

export type RawAnswer = z.infer<typeof answerSchema>;

export type CompareParse = { readonly ok: true; readonly answers: readonly RawAnswer[] } | { readonly ok: false; readonly error: string };

function withinQuestions(answers: readonly RawAnswer[], questionCount: number): CompareParse {
  const outside = answers.find((answer) => answer.question > questionCount);
  return outside === undefined ? { ok: true, answers } : { ok: false, error: `There is no question ${String(outside.question)}` };
}

export function parseCompareOutput(structured: unknown, text: string, questionCount: number): CompareParse {
  if (structured !== undefined) {
    const parsed = compareSchema.safeParse(structured);
    return parsed.success ? withinQuestions(parsed.data.answers, questionCount) : { ok: false, error: z.prettifyError(parsed.error) };
  }
  const fromText = parseJson(compareSchema, text);
  return fromText.ok ? withinQuestions(fromText.value.answers, questionCount) : { ok: false, error: fromText.error };
}
