import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { createContext, useContext } from "react";
import { pageLabel } from "./notes-model";

export interface QuoteJumpTarget {
  readonly annotationId?: string;
  readonly page: number;
}

export type QuoteJump = (target: QuoteJumpTarget) => void;

export const QuoteJumpContext = createContext<QuoteJump | null>(null);

function pageOf(attrs: Readonly<Record<string, unknown>>): number | undefined {
  const page = attrs["page"];
  return typeof page === "number" && Number.isInteger(page) && page >= 0 ? page : undefined;
}

function idOf(attrs: Readonly<Record<string, unknown>>, name: string): string | undefined {
  const id = attrs[name];
  return typeof id === "string" && id !== "" ? id : undefined;
}

export function quoteTarget(attrs: Readonly<Record<string, unknown>>): { readonly annotationId: string; readonly page: number } | undefined {
  const annotationId = idOf(attrs, "annotationId");
  const page = pageOf(attrs);
  return annotationId === undefined || page === undefined ? undefined : { annotationId, page };
}

export function claimTarget(attrs: Readonly<Record<string, unknown>>): { readonly claimId: string; readonly page: number } | undefined {
  const claimId = idOf(attrs, "claimId");
  const page = pageOf(attrs);
  return claimId === undefined || page === undefined ? undefined : { claimId, page };
}

interface JumpButtonProps {
  readonly label: string;
  readonly title: string;
  readonly testId: string;
  readonly onJump: () => void;
}

function JumpButton({ label, title, testId, onJump }: JumpButtonProps) {
  return (
    <button
      type="button"
      className="note-quote-jump"
      contentEditable={false}
      data-testid={testId}
      title={title}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onJump}
    >
      {label}
    </button>
  );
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
        <JumpButton
          label={`${pageLabel(target.page)} · 回到原文`}
          title="在閱讀器打開這段標註"
          testId="note-quote-jump"
          onJump={() => {
            jump(target);
          }}
        />
      )}
      <NodeViewContent className="note-quote-text" data-testid="note-quote-text" />
    </NodeViewWrapper>
  );
}

export function ClaimQuoteView({ node }: ReactNodeViewProps) {
  const jump = useContext(QuoteJumpContext);
  const attrs: Readonly<Record<string, unknown>> = node.attrs;
  const target = claimTarget(attrs);
  const page = target?.page;
  return (
    <NodeViewWrapper
      as="blockquote"
      className="note-quote note-quote-claim"
      data-testid="note-claim-quote"
      {...(target === undefined ? {} : { "data-claim-id": target.claimId })}
      {...(page === undefined ? {} : { "data-page": String(page), "data-page-label": `AI 論點 · ${pageLabel(page)}` })}
    >
      {target === undefined || jump === null ? null : (
        <JumpButton
          label={`AI 論點 · ${pageLabel(target.page)} · 回到原文`}
          title="在閱讀器打開這個論點引用的那一頁"
          testId="note-claim-jump"
          onJump={() => {
            jump({ page: target.page });
          }}
        />
      )}
      <NodeViewContent className="note-quote-text" data-testid="note-claim-text" />
    </NodeViewWrapper>
  );
}
