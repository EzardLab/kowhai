import { parse } from "yaml";
import type { z } from "zod";

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

function validate<Schema extends z.ZodType>(schema: Schema, raw: unknown): Parsed<z.output<Schema>> {
  const result = schema.safeParse(raw);
  return result.success ? { ok: true, value: result.data } : { ok: false, error: result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ") };
}

export function parseJsonText<Schema extends z.ZodType>(schema: Schema, text: string): Parsed<z.output<Schema>> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Not JSON" };
  }
  return validate(schema, raw);
}

export function parseYamlText<Schema extends z.ZodType>(schema: Schema, text: string): Parsed<z.output<Schema>> {
  let raw: unknown;
  try {
    raw = parse(text, { prettyErrors: false });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Not YAML" };
  }
  return validate(schema, raw);
}
