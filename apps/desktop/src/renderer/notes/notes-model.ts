import { listPapers, paperNote, type AnyClaim, type Library } from "@kowhai/core";
import type { JSONContent } from "@tiptap/core";
import * as Y from "yjs";

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function pageLabel(page: number): string {
  return `第 ${String(page + 1)} 頁`;
}

export interface QuotedAnnotation {
  readonly id: string;
  readonly page: number;
  readonly comment: string;
  readonly quote?: { readonly exact: string } | undefined;
}

export function annotationText(annotation: QuotedAnnotation): string {
  return text(annotation.quote?.exact) ?? text(annotation.comment) ?? `${pageLabel(annotation.page)}的標註`;
}

export function annotationQuoteContent(annotation: QuotedAnnotation): JSONContent {
  return {
    type: "annotationQuote",
    attrs: { annotationId: annotation.id, page: annotation.page },
    content: [{ type: "text", text: annotationText(annotation) }],
  };
}

export function claimQuoteContent(claim: AnyClaim): JSONContent {
  return {
    type: "claimQuote",
    attrs: { claimId: claim.id, page: claim.page },
    content: [{ type: "text", text: claim.text.trim() }],
  };
}

function hasText(node: Y.XmlFragment): boolean {
  return node.toArray().some((child) => (child instanceof Y.XmlText ? child.length > 0 : child instanceof Y.XmlFragment && hasText(child)));
}

export function papersWithNotes(library: Library): ReadonlySet<string> {
  const ids = listPapers(library).map((paper) => paper.id);
  return new Set(
    ids.filter((id) => {
      const note = paperNote(library, id);
      return note !== undefined && hasText(note);
    }),
  );
}
