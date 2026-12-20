import type { z } from "zod";
import type {
  annotationSchema,
  candidateFieldsSchema,
  claimFieldsSchema,
  comparisonCellFieldsSchema,
  comparisonFieldsSchema,
  comparisonQuestionSchema,
  cslItemSchema,
  inkSchema,
  jobSchema,
  memberSchema,
  paperCollectionFieldsSchema,
  paperSchema,
  readingStatusSchema,
  removalFieldsSchema,
  removalTargetSchema,
  replySchema,
  storedReviewSchema,
  suggestionFieldsSchema,
  suggestionTargetSchema,
  summaryFieldsSchema,
  textQuoteSchema,
} from "./schemas";

export type Member = z.infer<typeof memberSchema>;
export type Paper = z.infer<typeof paperSchema>;
export type PaperCollection = z.infer<typeof paperCollectionFieldsSchema> & { readonly paperIds: readonly string[] };
export type ReadingStatus = z.infer<typeof readingStatusSchema>;
export type CslItem = z.infer<typeof cslItemSchema>;
export type TextQuote = z.infer<typeof textQuoteSchema>;
export type Annotation = z.infer<typeof annotationSchema>;
export type Ink = z.infer<typeof inkSchema>;
export type Reply = z.infer<typeof replySchema>;
export type Job = z.infer<typeof jobSchema>;
export type StoredReview = z.infer<typeof storedReviewSchema>;

export type ReviewState = StoredReview["state"];
export type QuoteCheck = NonNullable<z.infer<typeof claimFieldsSchema>["quoteCheck"]>;

declare const verifiedByCore: unique symbol;

export interface VerifiedMark {
  readonly [verifiedByCore]: true;
}

export interface RejectedReview {
  readonly state: "rejected";
  readonly rejectedBy: string;
  readonly rejectedAt: string;
  readonly rejectionReason: string;
}

export type Review<S extends ReviewState> = S extends "verified"
  ? Extract<StoredReview, { state: "verified" }> & VerifiedMark
  : S extends "rejected"
    ? RejectedReview
    : Extract<StoredReview, { state: S }>;

export type Claim<S extends ReviewState> = z.infer<typeof claimFieldsSchema> & Review<S>;
export type AnyClaim = Claim<"pending"> | Claim<"verified"> | Claim<"rejected">;

export type PaperSummary<S extends ReviewState> = z.infer<typeof summaryFieldsSchema> & Review<S>;
export type AnyPaperSummary = PaperSummary<"pending"> | PaperSummary<"verified"> | PaperSummary<"rejected">;

export type PaperCandidate<S extends ReviewState> = z.infer<typeof candidateFieldsSchema> & Review<S>;
export type AnyPaperCandidate = PaperCandidate<"pending"> | PaperCandidate<"verified"> | PaperCandidate<"rejected">;

export type SuggestionTarget = z.infer<typeof suggestionTargetSchema>;
export type CollectionSuggestion<S extends ReviewState> = z.infer<typeof suggestionFieldsSchema> & Review<S>;
export type AnyCollectionSuggestion = CollectionSuggestion<"pending"> | CollectionSuggestion<"verified"> | CollectionSuggestion<"rejected">;

export type RemovalTarget = z.infer<typeof removalTargetSchema>;
export type RemovalSuggestion<S extends ReviewState> = z.infer<typeof removalFieldsSchema> & Review<S>;
export type AnyRemovalSuggestion = RemovalSuggestion<"pending"> | RemovalSuggestion<"verified"> | RemovalSuggestion<"rejected">;

export type ComparisonQuestion = z.infer<typeof comparisonQuestionSchema>;
export type Comparison = z.infer<typeof comparisonFieldsSchema> & { readonly paperIds: readonly string[]; readonly questions: readonly ComparisonQuestion[] };
export type ComparisonCell<S extends ReviewState> = z.infer<typeof comparisonCellFieldsSchema> & Review<S>;
export type AnyComparisonCell = ComparisonCell<"pending"> | ComparisonCell<"verified"> | ComparisonCell<"rejected">;

export type LibraryError =
  | "invalid-input"
  | "member-not-found"
  | "paper-not-found"
  | "annotation-not-found"
  | "job-not-found"
  | "job-finished"
  | "claim-not-found"
  | "candidate-not-found"
  | "suggestion-not-found"
  | "summary-not-found"
  | "already-reviewed"
  | "collection-not-found"
  | "name-taken"
  | "comparison-not-found"
  | "question-not-found"
  | "cell-not-found";

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: LibraryError; readonly message: string };
