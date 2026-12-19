import { listAnnotations, listClaims, paperNote, type Library, type Paper } from "@kowhai/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { EditorContent, ReactNodeViewRenderer, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { EmptyState } from "../shell/EmptyState";
import { PanelHandle } from "../shell/PanelHandle";
import { AnnotationItem, Button, IconButton, type IconName } from "../ui";
import { AnnotationQuote } from "./annotation-quote";
import { ClaimQuote } from "./claim-quote";
import { annotationQuoteContent, annotationText, claimQuoteContent, pageLabel, paperByline, quotableClaims } from "./notes-model";
import { ClaimQuoteView, QuoteJumpContext, QuoteView, type QuoteJump } from "./quote-view";

export interface NotePaneProps {
  readonly library: Library;
  readonly paper: Paper;
  readonly viewerId: string;
  readonly onJump: QuoteJump;
}

const QuoteWithJump = AnnotationQuote.extend({
  addNodeView() {
    return ReactNodeViewRenderer(QuoteView);
  },
});

const ClaimQuoteWithJump = ClaimQuote.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ClaimQuoteView);
  },
});

interface ToolProps {
  readonly editor: Editor;
}

function Toolbar({ editor }: ToolProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      heading: current.isActive("heading", { level: 2 }),
      bullets: current.isActive("bulletList"),
    }),
  });
  const tools: readonly { readonly id: string; readonly label: string; readonly icon: IconName; readonly on: boolean; readonly run: () => boolean }[] = [
    { id: "bold", label: "粗體", icon: "bold", on: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { id: "italic", label: "斜體", icon: "italic", on: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { id: "heading", label: "標題", icon: "heading", on: state.heading, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { id: "bullets", label: "清單", icon: "bullets", on: state.bullets, run: () => editor.chain().focus().toggleBulletList().run() },
  ];
  return (
    <div className="note-toolbar" role="toolbar" aria-label="筆記格式">
      {tools.map((tool) => (
        <IconButton
          key={tool.id}
          icon={tool.icon}
          label={tool.label}
          aria-pressed={tool.on}
          data-testid={`note-tool-${tool.id}`}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            tool.run();
          }}
        />
      ))}
    </div>
  );
}

function NoteEditor({ library, paper, viewerId, onJump }: NotePaneProps) {
  const fragment = paperNote(library, paper.id);
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ undoRedo: false, link: false }),
        QuoteWithJump,
        ClaimQuoteWithJump,
        ...(fragment === undefined ? [] : [Collaboration.configure({ fragment })]),
      ],
      editorProps: {
        attributes: { class: "note-editor-body text-body", "data-testid": "note-editor", "aria-label": "筆記內容" },
      },
    },
    [library, paper.id],
  );
  const annotations = listAnnotations(library, paper.id, viewerId);
  const claims = quotableClaims(listClaims(library, { paperId: paper.id }));

  return (
    <>
      <div className="note-main">
        <div className="screen-head">
          <h1 className="text-paper-title note-title" data-testid="note-paper-title">
            {paper.csl.title}
          </h1>
          <p className="screen-head-summary">{paperByline(paper)}</p>
          <Toolbar editor={editor} />
        </div>
        <div className="note-editor">
          <QuoteJumpContext.Provider value={onJump}>
            <EditorContent editor={editor} />
          </QuoteJumpContext.Provider>
        </div>
      </div>
      <aside className="panel note-panel" aria-label="可以引用的標註和論點">
        <PanelHandle panel="notes-quotes" />
        <section className="note-panel-section" aria-label="這篇論文的標註">
          <div className="panel-head">
            <span className="text-label">標註</span>
            <span className="note-count">{annotations.length}</span>
          </div>
          <div className="panel-body" data-testid="note-annotations">
            {annotations.length === 0 ? (
              <p className="panel-empty">這篇論文還沒有標註。在閱讀器裡畫的重點會出現在這裡，可以引用到筆記中。</p>
            ) : (
              annotations.map((annotation) => (
                <div className="note-annotation" key={annotation.id}>
                  <AnnotationItem
                    color="anno-gold"
                    reader="person"
                    author="我"
                    page={pageLabel(annotation.page)}
                    quote={annotationText(annotation)}
                    {...(annotation.comment === "" ? {} : { note: annotation.comment })}
                  />
                  <Button
                    size="sm"
                    data-testid="note-quote-annotation"
                    onClick={() => {
                      editor.chain().focus().insertContent(annotationQuoteContent(annotation)).run();
                    }}
                  >
                    引用到筆記
                  </Button>
                </div>
              ))
            )}
          </div>
        </section>
        <section className="note-panel-section" aria-label="這篇論文的 AI 論點">
          <div className="panel-head">
            <span className="text-label">AI 論點</span>
            <span className="note-count" data-testid="note-claim-count">
              {claims.confirmed.length}
            </span>
          </div>
          <div className="panel-body" data-testid="note-claims">
            {claims.confirmed.length === 0 ? (
              <p className="panel-empty" data-testid="note-claims-empty">
                還沒有確認過的 AI 論點。AI 讀完論文後，在「待確認」確認過的論點會出現在這裡，可以引用到筆記中。
              </p>
            ) : (
              claims.confirmed.map((claim) => (
                <div className="note-annotation" key={claim.id} data-testid="note-claim" data-claim-id={claim.id}>
                  <AnnotationItem
                    color="anno-green"
                    reader="agent"
                    author="AI"
                    page={pageLabel(claim.page)}
                    quote={claim.text}
                    note={`原文：${claim.quote.exact}`}
                  />
                  <Button
                    size="sm"
                    data-testid="note-quote-claim"
                    onClick={() => {
                      editor.chain().focus().insertContent(claimQuoteContent(claim)).run();
                    }}
                  >
                    引用到筆記
                  </Button>
                </div>
              ))
            )}
            {claims.waiting === 0 ? null : (
              <p className="panel-empty" data-testid="note-claims-waiting">
                {`還有 ${String(claims.waiting)} 則論點在「任務」等你確認，確認後才能引用。`}
              </p>
            )}
          </div>
        </section>
      </aside>
    </>
  );
}

export function NotePane(props: NotePaneProps) {
  return <NoteEditor {...props} />;
}

export function NoPaperChosen() {
  return (
    <div className="notes-empty">
      <EmptyState title="選一篇論文來寫筆記" testId="notes-pick">
        每篇論文有一份筆記，會跟著書庫同步。可以把標註引用進筆記裡。
      </EmptyState>
    </div>
  );
}
