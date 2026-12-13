import { z } from "zod";

export const readerAnnotationTypes = ["highlight", "underline", "note", "text", "image", "ink"] as const;

export const readerAnnotationSchema = z.looseObject({
  id: z.string().min(1),
  type: z.enum(readerAnnotationTypes),
  color: z.string(),
  pageLabel: z.string(),
  sortIndex: z.string(),
  position: z.looseObject({ pageIndex: z.number().int().nonnegative() }),
  text: z.string().optional(),
  comment: z.string(),
  tags: z.array(z.looseObject({ name: z.string() })),
  dateCreated: z.string(),
  dateModified: z.string(),
  authorName: z.string().optional(),
});

export type ReaderAnnotation = z.infer<typeof readerAnnotationSchema>;

const annotationListSchema = z.array(readerAnnotationSchema);
const idListSchema = z.array(z.string().min(1));

export function parseReaderAnnotations(value: unknown): ReaderAnnotation[] {
  return annotationListSchema.parse(value);
}

export function parseAnnotationIds(value: unknown): string[] {
  return idListSchema.parse(value);
}
