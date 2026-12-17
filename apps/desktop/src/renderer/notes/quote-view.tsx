import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { createContext, useContext } from "react";
import { pageLabel } from "./notes-model";

export type QuoteJump = (annotationId: string, page: number) => void;

export const QuoteJumpContext = createContext<QuoteJump | null>(null);

export function quoteTarget(attrs: Readonly<Record<string, unknown>>): { readonly annotationId: string; readonly page: number } | undefined {
  const annotationId = attrs["annotationId"];
  const page = attrs["page"];
  if (typeof annotationId !== "string" || annotationId === "" || typeof page !== "number" || !Number.isInteger(page) || page < 0) {
    return undefined;
  }
  return { annotationId, page };
}

export function QuoteView({ node }: ReactNodeViewProps) {
  const jump = useContext(QuoteJumpContext);
  const attrs: Readonly<Record<string, unknown>> = node.attrs;
  const target = quoteTarget(attrs);
  const page = target?.page;
  return (
    <NodeViewWrapper
      as="blockquote"
      className="note-quote"
      data-testid="note-quote"
      {...(target === undefined ? {} : { "data-annotation-id": target.annotationId })}
      {...(page === undefined ? {} : { "data-page": String(page), "data-page-label": pageLabel(page) })}
    >
      {target === undefined || jump === null ? null : (
        <button
          type="button"
          className="note-quote-jump"
          contentEditable={false}
          data-testid="note-quote-jump"
          title="在閱讀器打開這段標註"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            jump(target.annotationId, target.page);
          }}
        >
          {pageLabel(target.page)} · 回到原文
        </button>
      )}
      <NodeViewContent className="note-quote-text" data-testid="note-quote-text" />
    </NodeViewWrapper>
  );
}
