import { z } from "zod";

export const idSchema = z.string().min(1).max(200);
export const timestampSchema = z.string().min(1);
export const pageSchema = z.number().int().nonnegative();
export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const textQuoteSchema = z.object({
  exact: z.string().min(1),
  prefix: z.string(),
  suffix: z.string(),
});

export const rectSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);

export const cslItemSchema = z
  .object({
    type: z.string().min(1),
    title: z.string().min(1),
  })
  .catchall(z.json());

export const doiSchema = z.string().regex(/^10\.\d{4,9}\/\S+$/);
export const arxivIdSchema = z.string().regex(/^(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})(v\d+)?$/);
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

export const memberSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  color: colorSchema,
  addedAt: timestampSchema,
});

export const paperSchema = z.object({
  id: idSchema,
  csl: cslItemSchema,
  doi: doiSchema.optional(),
  arxivId: arxivIdSchema.optional(),
  sha256: sha256Schema.optional(),
  driveFileId: z.string().min(1).optional(),
  pageCount: z.number().int().positive().optional(),
  addedBy: idSchema,
  addedAt: timestampSchema,
  fromCandidate: idSchema.optional(),
});

export const readingStatuses = ["unread", "reading", "read"] as const;
export const readingStatusSchema = z.enum(readingStatuses);

export const paperCollectionFieldsSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(100),
  parentId: idSchema.optional(),
  createdBy: idSchema,
  createdAt: timestampSchema,
});

export const replySchema = z.object({
  id: idSchema,
  authorId: idSchema,
  text: z.string().min(1),
  createdAt: timestampSchema,
});

export const inkPathSchema = z
  .array(z.number())
  .min(2)
  .refine((points) => points.length % 2 === 0, "An ink path is a list of x, y pairs");

export const inkSchema = z.object({
  width: z.number().positive(),
  paths: z.array(inkPathSchema).min(1),
});

export const annotationKinds = ["highlight", "underline", "note", "text", "image", "ink"] as const;
export const visibilities = ["team", "private"] as const;

export const annotationSchema = z.object({
  id: idSchema,
  paperId: idSchema,
  kind: z.enum(annotationKinds),
  page: pageSchema,
  rects: z.array(rectSchema),
  quote: textQuoteSchema.optional(),
  fontSize: z.number().positive().optional(),
  rotation: z.number().optional(),
  ink: inkSchema.optional(),
  color: colorSchema,
  comment: z.string(),
  visibility: z.enum(visibilities),
  authorId: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  replies: z.array(replySchema),
});

export const jobKinds = ["find-papers", "extract-claims", "summarize", "classify", "compare"] as const;
export const jobOutcomes = ["succeeded", "failed", "cancelled"] as const;

export const jobSchema = z.object({
  id: idSchema,
  kind: z.enum(jobKinds),
  paperIds: z.array(idSchema),
  topic: z.string().optional(),
  requestedBy: idSchema,
  startedAt: timestampSchema,
  finishedAt: timestampSchema.optional(),
  outcome: z.enum(jobOutcomes).optional(),
  model: z.string().optional(),
  claudeVersion: z.string().optional(),
  sessionId: z.string().optional(),
  summary: z.string().optional(),
});

export const storedReviewSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("pending") }),
  z.object({
    state: z.literal("verified"),
    verifiedBy: idSchema,
    verifiedAt: timestampSchema,
    originalText: z.string().optional(),
  }),
  z.object({
    state: z.literal("rejected"),
    rejectedBy: idSchema,
    rejectedAt: timestampSchema,
    reason: z.string().min(1),
  }),
]);

export const quoteChecks = ["matched", "other-page", "not-found", "too-short"] as const;

export const claimFieldsSchema = z.object({
  id: idSchema,
  paperId: idSchema,
  jobId: idSchema,
  text: z.string().min(1),
  page: pageSchema,
  quote: textQuoteSchema,
  quoteCheck: z.enum(quoteChecks).optional(),
  proposedAt: timestampSchema,
});

export const summaryTextSchema = z.string().trim().min(1).max(20000);

export const summaryFieldsSchema = z.object({
  id: idSchema,
  paperId: idSchema,
  jobId: idSchema,
  text: summaryTextSchema,
  proposedAt: timestampSchema,
});

export const candidateFieldsSchema = z.object({
  id: idSchema,
  jobId: idSchema,
  csl: cslItemSchema,
  doi: doiSchema.optional(),
  arxivId: arxivIdSchema.optional(),
  reason: z.string(),
  proposedAt: timestampSchema,
});

export const suggestionTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("existing"), collectionId: idSchema }),
  z.object({ kind: z.literal("new"), name: paperCollectionFieldsSchema.shape.name, parentId: idSchema.optional() }),
]);

export const suggestionFieldsSchema = z
  .object({
    id: idSchema,
    jobId: idSchema,
    paperId: idSchema.optional(),
    fromCollectionId: idSchema.optional(),
    target: suggestionTargetSchema,
    reason: z.string().trim().min(1).max(500),
    proposedAt: timestampSchema,
  })
  .refine(
    ({ paperId, fromCollectionId, target }) => paperId !== undefined || (fromCollectionId === undefined && target.kind === "new"),
    "A suggestion without a paper can only make a new collection",
  );

export const removalTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("paper"), paperId: idSchema }),
  z.object({ kind: z.literal("collection"), collectionId: idSchema }),
]);

export const removalFieldsSchema = z.object({
  id: idSchema,
  jobId: idSchema,
  target: removalTargetSchema,
  reason: z.string().trim().min(1).max(500),
  proposedAt: timestampSchema,
});

export const comparisonFieldsSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(200),
  createdBy: idSchema,
  createdAt: timestampSchema,
});

export const comparisonQuestionTextSchema = z.string().trim().min(1).max(500);

export const storedComparisonQuestionSchema = z.object({
  text: comparisonQuestionTextSchema,
  addedBy: idSchema,
  addedAt: timestampSchema,
  order: z.number().int().nonnegative(),
});

export const comparisonQuestionSchema = storedComparisonQuestionSchema.omit({ order: true }).extend({ id: idSchema });

export const comparisonAnswerTextSchema = z.string().trim().min(1).max(2000);

export const comparisonCellFieldsSchema = z.object({
  id: idSchema,
  comparisonId: idSchema,
  paperId: idSchema,
  questionId: idSchema,
  jobId: idSchema,
  text: comparisonAnswerTextSchema,
  page: pageSchema,
  quote: textQuoteSchema,
  quoteCheck: z.enum(quoteChecks).optional(),
  proposedAt: timestampSchema,
});
