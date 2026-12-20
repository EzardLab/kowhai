import { z } from "zod";
import { doiSchema, idSchema, timestampSchema } from "./schemas";

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .transform((text) => (text.length === 0 ? null : text))
    .nullable();
}

const nameSchema = z.string().trim().min(1).max(200);

export const paperAuthorSchema = z.union([
  z
    .object({ family: nameSchema, given: z.string().trim().max(200).optional() })
    .transform(({ family, given }) => (given === undefined || given.length === 0 ? { family } : { family, given })),
  z.object({ literal: nameSchema }).transform(({ literal }) => ({ literal })),
]);

export const paperDetailSchemas = {
  title: z.string().trim().min(1).max(1000),
  authors: z.array(paperAuthorSchema).max(1000),
  year: z.number().int().min(1).max(9999).nullable(),
  venue: optionalText(500),
  doi: z
    .string()
    .trim()
    .transform((text) => (text.length === 0 ? null : text))
    .pipe(doiSchema.nullable())
    .nullable(),
  abstract: optionalText(20000),
};

export type PaperDetail = keyof typeof paperDetailSchemas;

const detailSchema: Readonly<Record<PaperDetail, z.ZodType>> = paperDetailSchemas;

export const paperDetails = ["title", "authors", "year", "venue", "doi", "abstract"] as const satisfies readonly PaperDetail[];

export const paperDetailsEditSchema = z.object({
  title: paperDetailSchemas.title.optional(),
  authors: paperDetailSchemas.authors.optional(),
  year: paperDetailSchemas.year.optional(),
  venue: paperDetailSchemas.venue.optional(),
  doi: paperDetailSchemas.doi.optional(),
  abstract: paperDetailSchemas.abstract.optional(),
});

export type PaperDetailValues = z.output<typeof paperDetailsEditSchema>;

export type PaperAuthor = z.input<typeof paperAuthorSchema>;

export function detailKey(detail: PaperDetail): string {
  return `detail:${detail}`;
}

const storedEditSchema = z.object({ by: idSchema, at: timestampSchema });

export interface DetailEdit {
  readonly by: string;
  readonly at: string;
}

interface StoredDetail {
  readonly value: unknown;
  readonly edit: DetailEdit;
}

function storedDetail(raw: Readonly<Record<string, unknown>>, detail: PaperDetail): StoredDetail | undefined {
  const stored = raw[detailKey(detail)];
  const edit = storedEditSchema.safeParse(stored);
  if (!edit.success || typeof stored !== "object" || stored === null) {
    return undefined;
  }
  const parsed = detailSchema[detail].safeParse(Reflect.get(stored, "value"));
  return parsed.success ? { value: parsed.data, edit: edit.data } : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const entries: [string, unknown][] = Object.entries(value);
  return Object.fromEntries(entries);
}

function put(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value === null || value === undefined) {
    Reflect.deleteProperty(target, key);
  } else {
    target[key] = value;
  }
}

function apply(paper: Record<string, unknown>, csl: Record<string, unknown>, detail: PaperDetail, value: unknown): void {
  switch (detail) {
    case "title":
      put(csl, "title", value);
      return;
    case "authors":
      put(csl, "author", Array.isArray(value) && value.length === 0 ? null : value);
      return;
    case "year":
      put(csl, "issued", typeof value === "number" ? { "date-parts": [[value]] } : null);
      return;
    case "venue":
      put(csl, "container-title", value);
      Reflect.deleteProperty(csl, "container-title-short");
      return;
    case "doi":
      put(csl, "DOI", value);
      put(paper, "doi", typeof value === "string" ? value.toLowerCase() : null);
      return;
    case "abstract":
      put(csl, "abstract", value);
      return;
  }
}

function withDetails(raw: unknown, details: Readonly<Partial<Record<PaperDetail, unknown>>>): unknown {
  const paper = record(raw);
  const csl = record(paper?.["csl"]);
  if (paper === undefined || csl === undefined) {
    return raw;
  }
  for (const detail of paperDetails) {
    if (Object.hasOwn(details, detail)) {
      apply(paper, csl, detail, details[detail]);
    }
  }
  paper["csl"] = csl;
  return paper;
}

export function withEditedDetails(raw: unknown): unknown {
  const paper = record(raw);
  if (paper === undefined) {
    return raw;
  }
  const details: Partial<Record<PaperDetail, unknown>> = {};
  for (const detail of paperDetails) {
    const stored = storedDetail(paper, detail);
    if (stored !== undefined) {
      details[detail] = stored.value;
    }
  }
  return withDetails(paper, details);
}

export function detailEdits(raw: unknown): Partial<Record<PaperDetail, DetailEdit>> {
  const paper = record(raw);
  const edits: Partial<Record<PaperDetail, DetailEdit>> = {};
  if (paper === undefined) {
    return edits;
  }
  for (const detail of paperDetails) {
    const stored = storedDetail(paper, detail);
    if (stored !== undefined) {
      edits[detail] = stored.edit;
    }
  }
  return edits;
}
