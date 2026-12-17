import type { CslItem } from "@kowhai/core";
import { z } from "zod";

const nameSchema = z.object({
  family: z.string().optional(),
  given: z.string().optional(),
  literal: z.string().optional(),
});

const namesSchema = z.array(nameSchema);

const dateSchema = z.object({
  "date-parts": z.array(z.array(z.union([z.number(), z.string()]))).optional(),
  raw: z.string().optional(),
  literal: z.string().optional(),
});

export type CslName = z.infer<typeof nameSchema>;

export function cslText(item: CslItem, field: string): string | undefined {
  const value: unknown = item[field];
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return undefined;
}

export function cslNames(item: CslItem, field: string): CslName[] {
  const parsed = namesSchema.safeParse(item[field]);
  if (!parsed.success) {
    return [];
  }
  return parsed.data.filter((name) => (name.family ?? name.given ?? name.literal ?? "").trim() !== "");
}

export function cslYear(item: CslItem): string | undefined {
  const parsed = dateSchema.safeParse(item["issued"]);
  if (!parsed.success) {
    return undefined;
  }
  const first = parsed.data["date-parts"]?.[0]?.[0];
  if (first !== undefined && /^\d{1,4}$/.test(String(first))) {
    return String(first);
  }
  const text = parsed.data.raw ?? parsed.data.literal;
  return text === undefined ? undefined : /\b(\d{4})\b/.exec(text)?.[1];
}
